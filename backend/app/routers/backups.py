from datetime import datetime
from pathlib import Path
import sqlite3

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.db.session import engine

router = APIRouter(prefix="/backups", tags=["backups"])


def _database_path() -> Path:
    if engine.url.drivername != "sqlite":
        raise HTTPException(status_code=400, detail="Backup automatico disponivel apenas para SQLite")
    database = engine.url.database
    if not database:
        raise HTTPException(status_code=400, detail="Banco de dados nao identificado")
    return Path(database).resolve()


def _backup_dir() -> Path:
    path = _database_path().parent / "backups"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _backup_info(path: Path) -> dict[str, str | int]:
    stat = path.stat()
    return {
        "nome": path.name,
        "tamanho_bytes": stat.st_size,
        "criado_em": datetime.fromtimestamp(stat.st_mtime).isoformat(),
    }


@router.post("")
def criar_backup() -> dict[str, str | int]:
    origem = _database_path()
    if not origem.exists():
        raise HTTPException(status_code=404, detail="Arquivo do banco nao encontrado")

    destino = _backup_dir() / f"horario_gvt.backup-{datetime.now().strftime('%Y%m%d-%H%M%S')}.db"
    origem_conn = sqlite3.connect(origem)
    try:
        destino_conn = sqlite3.connect(destino)
        try:
            origem_conn.backup(destino_conn)
        finally:
            destino_conn.close()
    finally:
        origem_conn.close()

    return _backup_info(destino)


@router.get("")
def listar_backups() -> list[dict[str, str | int]]:
    return [_backup_info(path) for path in sorted(_backup_dir().glob("*.db"), reverse=True)]


@router.get("/{nome}")
def baixar_backup(nome: str) -> FileResponse:
    if Path(nome).name != nome or not nome.endswith(".db"):
        raise HTTPException(status_code=400, detail="Nome de backup invalido")
    path = _backup_dir() / nome
    if not path.exists():
        raise HTTPException(status_code=404, detail="Backup nao encontrado")
    return FileResponse(path, filename=nome, media_type="application/octet-stream")
