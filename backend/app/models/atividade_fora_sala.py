from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.enums import TipoAtividadeForaSala


class AtividadeForaSala(Base):
    __tablename__ = "atividades_fora_sala"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professores.id"), nullable=False)
    tipo: Mapped[TipoAtividadeForaSala] = mapped_column(String(40), nullable=False)
    aulas_semanais: Mapped[int] = mapped_column(Integer, nullable=False)
    periodo_letivo: Mapped[str] = mapped_column(String(10), default="2026.1", nullable=False)
    semestre: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    observacoes: Mapped[str | None] = mapped_column(String(500))

    professor = relationship("Professor", back_populates="atividades_fora_sala")
    alocacoes = relationship(
        "AlocacaoAtividadeProfessor",
        back_populates="atividade",
        cascade="all, delete-orphan",
    )
