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
            "periodo_letivo",
            name="uq_oferta_curso_ano_semestre_disciplina_periodo",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    curso_id: Mapped[int | None] = mapped_column(ForeignKey("cursos.id"), nullable=True)
    disciplina_id: Mapped[int] = mapped_column(ForeignKey("disciplinas.id"), nullable=False)
    ano: Mapped[int] = mapped_column(Integer, nullable=False)
    semestre: Mapped[int] = mapped_column(Integer, nullable=False)
    aulas_semanais: Mapped[int] = mapped_column(Integer, nullable=False)
    periodo_letivo: Mapped[str] = mapped_column(String(10), nullable=False, default="2026.1")
    versao: Mapped[str] = mapped_column(String(80), nullable=False, default="Nova")
    observacoes: Mapped[str | None] = mapped_column(String(255), nullable=True)

    curso = relationship("Curso")
    disciplina = relationship("Disciplina")
