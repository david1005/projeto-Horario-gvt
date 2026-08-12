import hashlib

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.core.config import settings
from app.db import base
from app.db.session import Base, SessionLocal, engine
from app.models.curso import Curso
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
    _ensure_sqlite_columns()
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


def _ensure_sqlite_columns() -> None:
    if engine.url.drivername != "sqlite":
        return

    with engine.begin() as conn:
        columns = [row[1] for row in conn.execute(text("PRAGMA table_info(horarios_salvos)"))]
        if "status" not in columns:
            conn.execute(text("ALTER TABLE horarios_salvos ADD COLUMN status VARCHAR(30) NOT NULL DEFAULT 'rascunho'"))
        usuario_columns = [row[1] for row in conn.execute(text("PRAGMA table_info(usuario)"))]
        if "perfil" not in usuario_columns:
            conn.execute(text("ALTER TABLE usuario ADD COLUMN perfil VARCHAR(30) NOT NULL DEFAULT 'comum'"))
            conn.execute(text("UPDATE usuario SET perfil = 'admin' WHERE email = 'admin@gvt.com'"))
