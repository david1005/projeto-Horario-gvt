from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.core.config import settings
from app.core.passwords import hash_senha
from app.db import base
from app.db.session import Base, SessionLocal, engine
from app.models.curso import Curso
from app.models.periodo_letivo import PeriodoLetivo
from app.models.professor import Professor
from app.models.matriz_curricular import MatrizCurricularItem
from app.models.usuario import Usuario
from app.models.tipo_atividade import TipoAtividade
from app.routers import backups, cadastros, catalogo, auth

app = FastAPI(
    title="Sistema de Horarios GVT",
    version="0.1.0",
    description="API para organizar professores, turmas, cargas horarias e restricoes escolares.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(catalogo.router, prefix="/api", dependencies=[Depends(auth.usuario_atual)])
app.include_router(cadastros.router, prefix="/api", dependencies=[Depends(auth.usuario_atual)])
app.include_router(backups.router, prefix="/api")
app.include_router(auth.router)


@app.on_event("startup")
def startup() -> None:
    Base.metadata.create_all(bind=engine)
    _ensure_database_columns()
    db = SessionLocal()
    try:
        if db.query(Curso).count() == 0:
            db.add_all(
                [
                    Curso(nome="Enfermagem", sigla="A"),
                    Curso(nome="Informatica", sigla="B"),
                    Curso(nome="Redes de Computadores", sigla="C"),
                    Curso(nome="Regencia", sigla="D"),
                ]
            )
            db.commit()
        if db.query(PeriodoLetivo).count() == 0:
            periodo_atual = _periodo_letivo_atual()
            db.add_all(
                [
                    PeriodoLetivo(codigo=f"{ano}.{semestre}", descricao=f"{ano}.{semestre}", ativo=f"{ano}.{semestre}" == periodo_atual)
                    for ano in range(2026, 2029)
                    for semestre in (1, 2)
                ]
            )
            db.commit()
        periodos_ofertas = {
            codigo
            for (codigo,) in db.query(MatrizCurricularItem.periodo_letivo).distinct().all()
            if codigo
        }
        periodos_existentes = {
            codigo
            for (codigo,) in db.query(PeriodoLetivo.codigo).filter(PeriodoLetivo.codigo.in_(periodos_ofertas)).all()
        }
        for codigo in sorted(periodos_ofertas - periodos_existentes):
            db.add(PeriodoLetivo(codigo=codigo, descricao=f"{codigo} - legado", ativo=False))
        if periodos_ofertas - periodos_existentes:
            db.commit()
        if db.query(Usuario).filter(Usuario.email == "admin@gvt.com").first() is None:
            db.add(
                Usuario(
                    nome="Coordenador",
                    email="admin@gvt.com",
                    senha=hash_senha("admin1234"),
                    perfil="admin",
                )
            )
            db.commit()
        else:
            admin = db.query(Usuario).filter(Usuario.email == "admin@gvt.com").first()
            if admin.perfil != "admin":
                admin.perfil = "admin"
                db.commit()
        if db.query(Professor).filter(Professor.nome == "A DEFINIR").first() is None:
            db.add(
                Professor(
                    nome="A DEFINIR",
                    tipo="base_tecnica",
                    observacoes="Use este cadastro para componentes tecnicos ainda sem professor definido.",
                )
            )
            db.commit()
        tipos_atividade_padrao = [
            ("planejamento_individual", "Planejamento individual"),
            ("planejamento_coletivo", "Planejamento coletivo"),
            ("pca_elaboracao_correcao", "PCA - elaboracao/correcao"),
            ("folga", "Folga"),
            ("ppdt_alunos", "PPDT - alunos"),
            ("ppdt_pais", "PPDT - pais"),
            ("ppdt_dossie", "PPDT - dossie"),
            ("ppc", "PPC"),
            ("ppc_enem", "PPC ENEM"),
            ("reducao_jornada", "Reducao de jornada"),
            ("estagio", "Estagio"),
        ]
        codigos_existentes = {
            codigo for (codigo,) in db.query(TipoAtividade.codigo).all()
        }
        novos_tipos = [
            TipoAtividade(codigo=codigo, nome=nome)
            for codigo, nome in tipos_atividade_padrao
            if codigo not in codigos_existentes
        ]
        if novos_tipos:
            db.add_all(novos_tipos)
            db.commit()
    finally:
        db.close()


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


def _ensure_database_columns() -> None:
    with engine.begin() as conn:
        _add_column_if_missing(conn, "horarios_salvos", "status", "VARCHAR(30) NOT NULL DEFAULT 'rascunho'")
        _add_column_if_missing(conn, "usuario", "perfil", "VARCHAR(30) NOT NULL DEFAULT 'comum'")
        _add_column_if_missing(conn, "atribuicoes", "periodo_letivo", "VARCHAR(10) NOT NULL DEFAULT '2026.1'")
        _add_column_if_missing(conn, "atividades_fora_sala", "periodo_letivo", "VARCHAR(10) NOT NULL DEFAULT '2026.1'")
        _add_column_if_missing(conn, "horarios_salvos", "periodo_letivo", "VARCHAR(10) NOT NULL DEFAULT '2026.1'")
        _add_column_if_missing(conn, "matriz_curricular", "periodo_letivo", "VARCHAR(10) NOT NULL DEFAULT '2026.1'")
        _add_column_if_missing(conn, "cursos", "ativo", "BOOLEAN NOT NULL DEFAULT TRUE")
        _add_column_if_missing(conn, "cursos", "observacoes", "VARCHAR(255)")
        if engine.url.drivername != "sqlite":
            conn.execute(text("ALTER TABLE cursos ALTER COLUMN sigla TYPE VARCHAR(10)"))
        _ensure_oferta_curricular_structure(conn)
        conn.execute(text("UPDATE usuario SET perfil = 'admin' WHERE email = 'admin@gvt.com'"))


def _add_column_if_missing(conn, table_name: str, column_name: str, definition: str) -> None:
    if engine.url.drivername == "sqlite":
        columns = [row[1] for row in conn.execute(text(f"PRAGMA table_info({table_name})"))]
    else:
        columns = [
            row[0]
            for row in conn.execute(
                text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = current_schema() AND table_name = :table_name"
                ),
                {"table_name": table_name},
            )
        ]

    if column_name not in columns:
        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {definition}"))


def _ensure_oferta_curricular_structure(conn) -> None:
    if engine.url.drivername == "sqlite":
        return

    conn.execute(text("ALTER TABLE matriz_curricular ALTER COLUMN curso_id DROP NOT NULL"))
    conn.execute(
        text(
            "ALTER TABLE matriz_curricular "
            "DROP CONSTRAINT IF EXISTS uq_matriz_curso_ano_semestre_disciplina_versao"
        )
    )
    constraint_exists = conn.execute(
        text(
            "SELECT 1 FROM pg_constraint "
            "WHERE conname = 'uq_oferta_curso_ano_semestre_disciplina_periodo'"
        )
    ).scalar()
    if not constraint_exists:
        conn.execute(
            text(
                "ALTER TABLE matriz_curricular ADD CONSTRAINT "
                "uq_oferta_curso_ano_semestre_disciplina_periodo "
                "UNIQUE (curso_id, ano, semestre, disciplina_id, periodo_letivo)"
            )
        )


def _periodo_letivo_atual() -> str:
    from datetime import datetime

    agora = datetime.now()
    semestre = 1 if agora.month <= 6 else 2
    return f"{agora.year}.{semestre}"
