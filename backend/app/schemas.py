from pydantic import BaseModel, ConfigDict, Field


class CursoRead(BaseModel):
    id: int
    nome: str
    sigla: str

    model_config = ConfigDict(from_attributes=True)


class ProfessorCreate(BaseModel):
    nome: str = Field(min_length=2, max_length=160)
    tipo: str
    observacoes: str | None = None


class ProfessorRead(ProfessorCreate):
    id: int

    model_config = ConfigDict(from_attributes=True)


class DisciplinaCreate(BaseModel):
    nome: str = Field(min_length=2, max_length=160)
    base_curricular: str


class DisciplinaRead(DisciplinaCreate):
    id: int

    model_config = ConfigDict(from_attributes=True)


class MatrizCurricularCreate(BaseModel):
    curso_id: int
    ano: int = Field(ge=1, le=3)
    semestre: int = Field(ge=1, le=2)
    disciplina_id: int
    aulas_semanais: int = Field(ge=1, le=45)
    versao: str = Field(default="Nova", min_length=2, max_length=80)
    observacoes: str | None = None


class MatrizCurricularRead(MatrizCurricularCreate):
    id: int
    curso_nome: str
    curso_sigla: str
    disciplina_nome: str
    base_curricular: str


class MatrizCurricularLoteItem(BaseModel):
    disciplina_id: int
    aulas_semanais: int = Field(ge=1, le=45)


class MatrizCurricularLoteCreate(BaseModel):
    curso_id: int
    ano: int = Field(ge=1, le=3)
    semestre: int = Field(ge=1, le=2)
    versao: str = Field(default="Nova", min_length=2, max_length=80)
    observacoes: str | None = None
    disciplinas: list[MatrizCurricularLoteItem]


class MatrizCurricularLoteRead(BaseModel):
    criadas: list[MatrizCurricularRead]
    ignoradas: list[str]


class TurmaCreate(BaseModel):
    ano: int = Field(ge=1, le=3)
    nome: str = Field(min_length=2, max_length=80)
    curso_id: int
    semestre_estagio: int | None = Field(default=None, ge=1, le=2)
    turno_estagio: str | None = None


class TurmaRead(TurmaCreate):
    id: int
    curso_nome: str
    curso_sigla: str


class AtribuicaoCreate(BaseModel):
    professor_id: int
    disciplina_id: int
    turma_id: int
    aulas_semanais: int = Field(ge=1, le=45)
    prefere_aula_dupla: bool = False
    semestre: int = Field(default=1, ge=1, le=2)
    observacoes: str | None = None


class AtribuicaoRead(AtribuicaoCreate):
    id: int
    professor_nome: str
    disciplina_nome: str
    turma_nome: str


class AtribuicaoLoteItem(BaseModel):
    turma_id: int
    aulas_semanais: int = Field(ge=1, le=45)


class AtribuicaoLoteCreate(BaseModel):
    professor_id: int
    disciplina_id: int
    turma_ids: list[int] = Field(default_factory=list)
    turmas: list[AtribuicaoLoteItem] = Field(default_factory=list)
    aulas_semanais: int = Field(ge=1, le=45)
    prefere_aula_dupla: bool = False
    semestre: int = Field(default=1, ge=1, le=2)
    observacoes: str | None = None


class AtribuicaoLoteRead(BaseModel):
    criadas: list[AtribuicaoRead]
    ignoradas: list[str]


class AtividadeForaSalaCreate(BaseModel):
    professor_id: int
    tipo: str
    aulas_semanais: int = Field(ge=1, le=45)
    semestre: int = Field(default=1, ge=1, le=2)
    observacoes: str | None = None


class AtividadeForaSalaRead(AtividadeForaSalaCreate):
    id: int
    professor_nome: str


class HorarioSalvoCreate(BaseModel):
    nome: str = Field(min_length=2, max_length=160)
    semestre: int = Field(ge=1, le=2)
    grade: dict[str, int]
    fixas: list[str] = []
    status: str = "rascunho"
    observacoes: str | None = None


class HorarioSalvoRead(BaseModel):
    id: int
    nome: str
    semestre: int
    grade: dict[str, int]
    fixas: list[str]
    status: str
    observacoes: str | None = None
    criado_em: str


class HorarioPdfRequest(BaseModel):
    nome: str | None = None
    semestre: int = Field(ge=1, le=2)
    grade: dict[str, int]
    fixas: list[str] = []
    turma_id: int | None = None
    professor_id: int | None = None
