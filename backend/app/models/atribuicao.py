from sqlalchemy import Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class Atribuicao(Base):
    __tablename__ = "atribuicoes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professores.id"), nullable=False)
    disciplina_id: Mapped[int] = mapped_column(ForeignKey("disciplinas.id"), nullable=False)
    turma_id: Mapped[int] = mapped_column(ForeignKey("turmas.id"), nullable=False)
    aulas_semanais: Mapped[int] = mapped_column(Integer, nullable=False)
    prefere_aula_dupla: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    periodo_letivo: Mapped[str] = mapped_column(String(10), default="2026.1", nullable=False)
    semestre: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    observacoes: Mapped[str | None] = mapped_column(String(500))

    professor = relationship("Professor", back_populates="atribuicoes")
    disciplina = relationship("Disciplina", back_populates="atribuicoes")
    turma = relationship("Turma", back_populates="atribuicoes")
    aulas_alocadas = relationship("AulaAlocada", back_populates="atribuicao")
