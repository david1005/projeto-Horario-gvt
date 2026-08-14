from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class AulaAlocada(Base):
    __tablename__ = "aulas_alocadas"
    __table_args__ = (
        UniqueConstraint("turma_id", "semestre", "dia_semana", "periodo", name="uq_aula_por_turma_periodo"),
        UniqueConstraint("professor_id", "semestre", "dia_semana", "periodo", name="uq_aula_por_professor_periodo"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    atribuicao_id: Mapped[int] = mapped_column(ForeignKey("atribuicoes.id"), nullable=False)
    turma_id: Mapped[int] = mapped_column(ForeignKey("turmas.id"), nullable=False)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professores.id"), nullable=False)
    semestre: Mapped[int] = mapped_column(Integer, nullable=False)
    dia_semana: Mapped[str] = mapped_column(String(20), nullable=False)
    periodo: Mapped[int] = mapped_column(Integer, nullable=False)

    atribuicao = relationship("Atribuicao", back_populates="aulas_alocadas")


class HorarioSalvo(Base):
    __tablename__ = "horarios_salvos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    nome: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    periodo_letivo: Mapped[str] = mapped_column(String(10), default="2026.1", nullable=False)
    semestre: Mapped[int] = mapped_column(Integer, nullable=False)
    grade: Mapped[dict] = mapped_column(JSON, nullable=False)
    fixas: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(30), default="rascunho", nullable=False)
    observacoes: Mapped[str | None] = mapped_column(String(500))
    criado_em: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
