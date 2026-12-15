from datetime import datetime
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
from urllib.parse import unquote

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy import create_engine, text

from app.core.config import settings
from app.db.session import engine
from app.models.usuario import Usuario
from app.routers.auth import exigir_admin

router = APIRouter(prefix="/backups", tags=["backups"])
MAX_BACKUP_BYTES = 512 * 1024 * 1024


def _database_path() -> Path:
    database = engine.url.database
    if not database:
        raise HTTPException(status_code=400, detail="Banco de dados nao identificado")
    return Path(database).resolve()


def _backup_dir() -> Path:
    if engine.url.get_backend_name() == "sqlite":
        path = _database_path().parent / "backups"
    elif settings.backup_dir:
        path = Path(settings.backup_dir).expanduser().resolve()
    elif os.name == "nt":
        path = Path.home() / "HorarioGVT" / "backups"
    else:
        path = Path(__file__).resolve().parents[2] / "backups"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _postgres_executable(programa: str) -> str:
    executable = shutil.which(programa)
    if executable:
        return executable

    if os.name == "nt":
        postgres_root = Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "PostgreSQL"
        candidates = list(postgres_root.glob(f"*/bin/{programa}.exe"))
        if candidates:
            return str(max(candidates, key=lambda path: path.stat().st_mtime))

    raise HTTPException(
        status_code=500,
        detail=f"{programa} nao encontrado no servidor. Instale o cliente do PostgreSQL.",
    )


def _postgres_connection_args() -> list[str]:
    url = engine.url
    argumentos: list[str] = []
    if url.host:
        argumentos.extend(["--host", url.host])
    if url.port:
        argumentos.extend(["--port", str(url.port)])
    if url.username:
        argumentos.extend(["--username", url.username])
    return argumentos


def _postgres_environment() -> dict[str, str]:
    ambiente = os.environ.copy()
    if engine.url.password:
        ambiente["PGPASSWORD"] = engine.url.password
    return ambiente


def _criar_backup_postgresql(destino: Path) -> None:
    url = engine.url
    if not url.database:
        raise HTTPException(status_code=400, detail="Banco de dados nao identificado")

    comando = [_postgres_executable("pg_dump"), "--format=custom", "--no-password"]
    comando.extend(_postgres_connection_args())
    comando.append(url.database)

    with destino.open("wb") as arquivo:
        resultado = subprocess.run(
            comando,
            stdout=arquivo,
            stderr=subprocess.PIPE,
            env=_postgres_environment(),
            check=False,
        )
    if resultado.returncode != 0:
        destino.unlink(missing_ok=True)
        stderr = resultado.stderr.decode(errors="replace").strip()
        detalhe = stderr.splitlines()[-1] if stderr else "erro desconhecido"
        raise HTTPException(status_code=500, detail=f"Falha ao gerar backup do PostgreSQL: {detalhe}")


def _validar_backup_postgresql(arquivo: Path) -> None:
    resultado = subprocess.run(
        [_postgres_executable("pg_restore"), "--list", str(arquivo)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        env=_postgres_environment(),
        check=False,
    )
    if resultado.returncode != 0:
        stderr = resultado.stderr.decode(errors="replace").strip()
        detalhe = stderr.splitlines()[-1] if stderr else "arquivo invalido"
        raise HTTPException(status_code=400, detail=f"Backup PostgreSQL invalido: {detalhe}")


def _encerrar_conexoes_postgresql() -> None:
    database = engine.url.database
    if not database:
        raise HTTPException(status_code=400, detail="Banco de dados nao identificado")

    engine.dispose()
    maintenance_engine = create_engine(
        engine.url.set(database="postgres"),
        isolation_level="AUTOCOMMIT",
        pool_pre_ping=True,
    )
    try:
        with maintenance_engine.connect() as connection:
            connection.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname = :database AND pid <> pg_backend_pid()"
                ),
                {"database": database},
            )
    finally:
        maintenance_engine.dispose()


def _restaurar_backup_postgresql(arquivo: Path) -> None:
    database = engine.url.database
    if not database:
        raise HTTPException(status_code=400, detail="Banco de dados nao identificado")

    comando = [
        _postgres_executable("pg_restore"),
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
        "--exit-on-error",
        "--no-password",
    ]
    comando.extend(_postgres_connection_args())
    comando.extend(["--dbname", database, str(arquivo)])
    resultado = subprocess.run(
        comando,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        env=_postgres_environment(),
        check=False,
    )
    engine.dispose()
    if resultado.returncode != 0:
        stderr = resultado.stderr.decode(errors="replace").strip()
        detalhe = stderr.splitlines()[-1] if stderr else "erro desconhecido"
        raise HTTPException(status_code=500, detail=f"Falha ao restaurar backup: {detalhe}")


def _backup_info(path: Path) -> dict[str, str | int]:
    stat = path.stat()
    return {
        "nome": path.name,
        "tamanho_bytes": stat.st_size,
        "criado_em": datetime.fromtimestamp(stat.st_mtime).isoformat(),
    }


@router.post("")
def criar_backup(_: Usuario = Depends(exigir_admin)) -> dict[str, str | int]:
    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    if engine.url.get_backend_name() == "sqlite":
        origem = _database_path()
        if not origem.exists():
            raise HTTPException(status_code=404, detail="Arquivo do banco nao encontrado")

        destino = _backup_dir() / f"horario_gvt.backup-{timestamp}.db"
        origem_conn = sqlite3.connect(origem)
        try:
            destino_conn = sqlite3.connect(destino)
            try:
                origem_conn.backup(destino_conn)
            finally:
                destino_conn.close()
        finally:
            origem_conn.close()
    elif engine.url.get_backend_name() == "postgresql":
        destino = _backup_dir() / f"horario_gvt.backup-{timestamp}.dump"
        _criar_backup_postgresql(destino)
    else:
        raise HTTPException(status_code=400, detail="Banco de dados nao suportado para backup automatico")

    return _backup_info(destino)


@router.get("")
def listar_backups(_: Usuario = Depends(exigir_admin)) -> list[dict[str, str | int]]:
    extensao = "*.db" if engine.url.get_backend_name() == "sqlite" else "*.dump"
    arquivos = list(_backup_dir().glob(extensao))
    return [_backup_info(path) for path in sorted(arquivos, key=lambda path: path.stat().st_mtime, reverse=True)]


@router.post("/restore")
async def restaurar_backup(
    request: Request,
    x_backup_filename: str | None = Header(default=None, alias="X-Backup-Filename"),
    _: Usuario = Depends(exigir_admin),
) -> dict[str, object]:
    if engine.url.get_backend_name() != "postgresql":
        raise HTTPException(status_code=400, detail="Restauracao automatica disponivel apenas para PostgreSQL")

    nome_original = unquote(x_backup_filename or "")
    if not nome_original or Path(nome_original).name != nome_original or not nome_original.lower().endswith(".dump"):
        raise HTTPException(status_code=400, detail="Selecione um arquivo de backup .dump valido")

    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    arquivo_importado = _backup_dir() / f"horario_gvt.importado-{timestamp}.dump"
    tamanho = 0
    try:
        with arquivo_importado.open("wb") as destino:
            async for bloco in request.stream():
                tamanho += len(bloco)
                if tamanho > MAX_BACKUP_BYTES:
                    raise HTTPException(status_code=413, detail="O arquivo excede o limite de 512 MB")
                destino.write(bloco)
        if tamanho == 0:
            raise HTTPException(status_code=400, detail="O arquivo de backup esta vazio")
        _validar_backup_postgresql(arquivo_importado)
    except Exception:
        arquivo_importado.unlink(missing_ok=True)
        raise

    backup_seguranca = _backup_dir() / f"horario_gvt.antes-restauracao-{timestamp}.dump"
    _criar_backup_postgresql(backup_seguranca)

    try:
        _encerrar_conexoes_postgresql()
        _restaurar_backup_postgresql(arquivo_importado)
    except HTTPException as erro_restauracao:
        try:
            _encerrar_conexoes_postgresql()
            _restaurar_backup_postgresql(backup_seguranca)
        except HTTPException as erro_recuperacao:
            raise HTTPException(
                status_code=500,
                detail=f"{erro_restauracao.detail}. A recuperacao automatica tambem falhou: {erro_recuperacao.detail}",
            ) from erro_recuperacao
        raise HTTPException(
            status_code=500,
            detail=f"{erro_restauracao.detail}. O banco anterior foi recuperado automaticamente.",
        ) from erro_restauracao

    return {
        "mensagem": "Backup restaurado com sucesso",
        "arquivo": _backup_info(arquivo_importado),
        "backup_seguranca": _backup_info(backup_seguranca),
    }


@router.get("/{nome}")
def baixar_backup(nome: str, _: Usuario = Depends(exigir_admin)) -> FileResponse:
    if Path(nome).name != nome or Path(nome).suffix not in {".db", ".dump"}:
        raise HTTPException(status_code=400, detail="Nome de backup invalido")
    path = _backup_dir() / nome
    if not path.exists():
        raise HTTPException(status_code=404, detail="Backup nao encontrado")
    return FileResponse(path, filename=nome, media_type="application/octet-stream")
