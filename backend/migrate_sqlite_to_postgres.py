import argparse
import os
from pathlib import Path

from sqlalchemy import create_engine, delete
from sqlalchemy.orm import sessionmaker

from app.db.session import Base
from app.models import (
    AtividadeForaSala,
    Atribuicao,
    AulaAlocada,
    Curso,
    Disciplina,
    HorarioSalvo,
    MatrizCurricularItem,
    Professor,
    RestricaoProfessor,
    Turma,
    Usuario,
)


COPY_ORDER = [
    Usuario,
    Curso,
    Disciplina,
    Professor,
    Turma,
    MatrizCurricularItem,
    Atribuicao,
    AtividadeForaSala,
    RestricaoProfessor,
    AulaAlocada,
    HorarioSalvo,
]

DELETE_ORDER = list(reversed(COPY_ORDER))


def normalize_postgres_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def make_engine(url: str):
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(normalize_postgres_url(url), connect_args=connect_args, pool_pre_ping=True)


def row_to_dict(row) -> dict:
    return {column.name: getattr(row, column.name) for column in row.__table__.columns}


def migrate(sqlite_url: str, postgres_url: str, replace: bool) -> None:
    if not sqlite_url.startswith("sqlite"):
        raise SystemExit("SQLITE_DATABASE_URL precisa apontar para SQLite.")
    if not postgres_url.startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
        raise SystemExit("DATABASE_URL precisa apontar para PostgreSQL.")

    sqlite_engine = make_engine(sqlite_url)
    postgres_engine = make_engine(postgres_url)
    Base.metadata.create_all(bind=postgres_engine)

    SqliteSession = sessionmaker(bind=sqlite_engine)
    PostgresSession = sessionmaker(bind=postgres_engine)

    source = SqliteSession()
    target = PostgresSession()
    try:
        if replace:
            for model in DELETE_ORDER:
                target.execute(delete(model))
            target.commit()

        for model in COPY_ORDER:
            rows = source.query(model).order_by(model.id).all()
            if not rows:
                print(f"{model.__tablename__}: 0")
                continue
            target.bulk_insert_mappings(model, [row_to_dict(row) for row in rows])
            target.commit()
            print(f"{model.__tablename__}: {len(rows)}")
    finally:
        source.close()
        target.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Migra dados do SQLite local para PostgreSQL.")
    parser.add_argument(
        "--sqlite-url",
        default=os.getenv("SQLITE_DATABASE_URL", "sqlite:///./horario_gvt.db"),
        help="URL do banco SQLite de origem.",
    )
    parser.add_argument(
        "--postgres-url",
        default=os.getenv("DATABASE_URL"),
        help="URL do PostgreSQL de destino.",
    )
    parser.add_argument("--replace", action="store_true", help="Limpa o PostgreSQL antes de copiar.")
    args = parser.parse_args()

    if not args.postgres_url:
        raise SystemExit("Informe DATABASE_URL ou use --postgres-url.")

    sqlite_path = args.sqlite_url.removeprefix("sqlite:///")
    if args.sqlite_url.startswith("sqlite:///") and not Path(sqlite_path).exists():
        raise SystemExit(f"SQLite nao encontrado: {sqlite_path}")

    migrate(args.sqlite_url, args.postgres_url, args.replace)


if __name__ == "__main__":
    main()
