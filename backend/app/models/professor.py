from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.enums import TipoProfessor


class Professor(Base):
    __tablename__ = "professores"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    nome: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    tipo: Mapped[TipoProfessor] = mapped_column(String(30), nullable=False)
    observacoes: Mapped[str | None] = mapped_column(String(500))

    atribuicoes = relationship("Atribuicao", back_populates="professor")
    atividades_fora_sala = relationship("AtividadeForaSala", back_populates="professor")
    restricoes = relationship("RestricaoProfessor", back_populates="professor")

