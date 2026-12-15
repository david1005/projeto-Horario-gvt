from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class AlocacaoAtividadeProfessor(Base):
    __tablename__ = "alocacoes_atividade_professor"
    __table_args__ = (
        UniqueConstraint(
            "atividade_id",
            "dia_semana",
            "periodo",
            name="uq_alocacao_atividade_dia_periodo",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    atividade_id: Mapped[int] = mapped_column(
        ForeignKey("atividades_fora_sala.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    dia_semana: Mapped[str] = mapped_column(String(20), nullable=False)
    periodo: Mapped[int] = mapped_column(Integer, nullable=False)

    atividade = relationship("AtividadeForaSala", back_populates="alocacoes")
