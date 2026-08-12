from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class Turma(Base):
    __tablename__ = "turmas"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    ano: Mapped[int] = mapped_column(Integer, nullable=False)
    nome: Mapped[str] = mapped_column(String(80), nullable=False)
    curso_id: Mapped[int] = mapped_column(ForeignKey("cursos.id"), nullable=False)
    semestre_estagio: Mapped[int | None] = mapped_column(Integer)
    turno_estagio: Mapped[str | None] = mapped_column(String(40))

    curso = relationship("Curso", back_populates="turmas")
    atribuicoes = relationship("Atribuicao", back_populates="turma")

