from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class MatrizCurricularItem(Base):
    __tablename__ = "matriz_curricular"
    __table_args__ = (
        UniqueConstraint(
            "curso_id",
            "ano",
            "semestre",
            "disciplina_id",
            "versao",
            name="uq_matriz_curso_ano_semestre_disciplina_versao",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    curso_id: Mapped[int] = mapped_column(ForeignKey("cursos.id"), nullable=False)
    disciplina_id: Mapped[int] = mapped_column(ForeignKey("disciplinas.id"), nullable=False)
    ano: Mapped[int] = mapped_column(Integer, nullable=False)
    semestre: Mapped[int] = mapped_column(Integer, nullable=False)
    aulas_semanais: Mapped[int] = mapped_column(Integer, nullable=False)
    versao: Mapped[str] = mapped_column(String(80), nullable=False, default="Nova")
    observacoes: Mapped[str | None] = mapped_column(String(255), nullable=True)

    curso = relationship("Curso")
    disciplina = relationship("Disciplina")
