from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.enums import BaseCurricular


class Disciplina(Base):
    __tablename__ = "disciplinas"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    nome: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    base_curricular: Mapped[BaseCurricular] = mapped_column(String(20), nullable=False)

    atribuicoes = relationship("Atribuicao", back_populates="disciplina")

