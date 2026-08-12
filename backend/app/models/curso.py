from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class Curso(Base):
    __tablename__ = "cursos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    nome: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    sigla: Mapped[str] = mapped_column(String(1), nullable=False, unique=True)

    turmas = relationship("Turma", back_populates="curso")

