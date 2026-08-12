from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.enums import TipoRestricao


class RestricaoProfessor(Base):
    __tablename__ = "restricoes_professor"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professores.id"), nullable=False)
    tipo: Mapped[TipoRestricao] = mapped_column(String(30), nullable=False)
    dia_semana: Mapped[str] = mapped_column(String(20), nullable=False)
    aula_inicio: Mapped[int] = mapped_column(Integer, nullable=False)
    aula_fim: Mapped[int] = mapped_column(Integer, nullable=False)
    motivo: Mapped[str | None] = mapped_column(String(300))

    professor = relationship("Professor", back_populates="restricoes")

