import hashlib

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.core.config import settings
from app.db import base
from app.db.session import Base, SessionLocal, engine
from app.models.curso import Curso
from app.models.periodo_letivo import PeriodoLetivo
from app.models.professor import Professor
from app.models.usuario import Usuario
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

app.include_router(catalogo.router, prefix="/api")
app.include_router(cadastros.router, prefix="/api")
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
        if db.query(Usuario).filter(Usuario.email == "admin@gvt.com").first() is None:
            db.add(
                Usuario(
                    nome="Coordenador",
                    email="admin@gvt.com",
                    senha=hashlib.sha256("admin1234".encode()).hexdigest(),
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


def _periodo_letivo_atual() -> str:
    from datetime import datetime

    agora = datetime.now()
    semestre = 1 if agora.month <= 6 else 2
    return f"{agora.year}.{semestre}"
