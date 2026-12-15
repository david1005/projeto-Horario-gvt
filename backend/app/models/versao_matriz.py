from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class VersaoMatrizCurricular(Base):
    __tablename__ = "versoes_matriz_curricular"
    __table_args__ = (
        UniqueConstraint("curso_id", "nome", name="uq_versao_matriz_curso_nome"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    curso_id: Mapped[int] = mapped_column(ForeignKey("cursos.id"), nullable=False)
    nome: Mapped[str] = mapped_column(String(120), nullable=False)
    ano_referencia: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="rascunho")
    observacoes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())

    curso = relationship("Curso")
    componentes = relationship(
        "ComponenteMatrizCurricular",
        back_populates="matriz",
        cascade="all, delete-orphan",
    )


class ComponenteMatrizCurricular(Base):
    __tablename__ = "componentes_matriz_curricular"
    __table_args__ = (
        UniqueConstraint(
            "matriz_id",
            "disciplina_id",
            "ano",
            "semestre",
            name="uq_componente_matriz_disciplina_ano_semestre",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    matriz_id: Mapped[int] = mapped_column(
        ForeignKey("versoes_matriz_curricular.id", ondelete="CASCADE"),
        nullable=False,
    )
    disciplina_id: Mapped[int] = mapped_column(ForeignKey("disciplinas.id"), nullable=False)
    ano: Mapped[int] = mapped_column(Integer, nullable=False)
    semestre: Mapped[int] = mapped_column(Integer, nullable=False)
    aulas_semanais: Mapped[int] = mapped_column(Integer, nullable=False)
    carga_horaria_total: Mapped[int | None] = mapped_column(Integer, nullable=True)
    observacoes: Mapped[str | None] = mapped_column(String(500), nullable=True)

    matriz = relationship("VersaoMatrizCurricular", back_populates="componentes")
    disciplina = relationship("Disciplina")
