from pydantic import BaseModel, ConfigDict, Field


class CursoCreate(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    sigla: str = Field(min_length=1, max_length=10)
    ativo: bool = True
    observacoes: str | None = Field(default=None, max_length=255)


class CursoRead(CursoCreate):
    id: int

    model_config = ConfigDict(from_attributes=True)


class PeriodoLetivoCreate(BaseModel):
    codigo: str = Field(min_length=6, max_length=6)
    descricao: str | None = Field(default=None, max_length=120)
    ativo: bool = False


class PeriodoLetivoRead(PeriodoLetivoCreate):
    id: int

    model_config = ConfigDict(from_attributes=True)


class AproveitarPeriodoCreate(BaseModel):
    origem: str = Field(min_length=6, max_length=6)
    destino: str = Field(min_length=6, max_length=6)
    copiar_cargas: bool = True
    copiar_atividades: bool = True
    copiar_horarios: bool = False


class AproveitarPeriodoRead(BaseModel):
    cargas_criadas: int
    cargas_ignoradas: int
    atividades_criadas: int
    atividades_ignoradas: int
    horarios_criados: int
    horarios_ignorados: int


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
    curso_id: int | None = None
    ano: int = Field(ge=1, le=3)
    semestre: int = Field(ge=1, le=2)
    disciplina_id: int
    aulas_semanais: int = Field(ge=1, le=45)
    periodo_letivo: str = Field(default="2026.1", min_length=6, max_length=6)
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
    curso_id: int | None = None
    ano: int = Field(ge=1, le=3)
    semestre: int = Field(ge=1, le=2)
    periodo_letivo: str = Field(default="2026.1", min_length=6, max_length=6)
    versao: str = Field(default="Nova", min_length=2, max_length=80)
    observacoes: str | None = None
    disciplinas: list[MatrizCurricularLoteItem]


class MatrizCurricularLoteRead(BaseModel):
    criadas: list[MatrizCurricularRead]
    ignoradas: list[str]


class VersaoMatrizCreate(BaseModel):
    curso_id: int
    nome: str = Field(min_length=2, max_length=120)
    ano_referencia: int | None = Field(default=None, ge=2000, le=2200)
    status: str = Field(default="rascunho", pattern="^(rascunho|ativa|arquivada)$")
    observacoes: str | None = Field(default=None, max_length=500)


class VersaoMatrizRead(VersaoMatrizCreate):
    id: int
    curso_nome: str
    curso_sigla: str
    total_componentes: int
    semestres_preenchidos: int
    criado_em: str


class ComponenteMatrizCreate(BaseModel):
    disciplina_id: int
    ano: int = Field(ge=1, le=3)
    semestre: int = Field(ge=1, le=2)
    aulas_semanais: int = Field(ge=1, le=45)
    carga_horaria_total: int | None = Field(default=None, ge=1, le=5000)
    observacoes: str | None = Field(default=None, max_length=500)


class ComponenteMatrizRead(ComponenteMatrizCreate):
    id: int
    matriz_id: int
    disciplina_nome: str
    base_curricular: str


class AtivacaoMatrizSelecao(BaseModel):
    matriz_id: int
    anos: list[int] = Field(min_length=1)


class AtivacaoMatrizCreate(BaseModel):
    periodo_letivo: str = Field(min_length=6, max_length=6)
    selecoes: list[AtivacaoMatrizSelecao] = Field(min_length=1)


class AtivacaoMatrizRead(BaseModel):
    ofertas_criadas: int
    ofertas_ignoradas: int
    cursos_processados: int
    series_processadas: int
    semestre: int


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
    periodo_letivo: str = Field(default="2026.1", min_length=6, max_length=6)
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
    periodo_letivo: str = Field(default="2026.1", min_length=6, max_length=6)
    semestre: int = Field(default=1, ge=1, le=2)
    observacoes: str | None = None


class AtribuicaoLoteRead(BaseModel):
    criadas: list[AtribuicaoRead]
    ignoradas: list[str]


class AtividadeForaSalaCreate(BaseModel):
    professor_id: int
    tipo: str
    aulas_semanais: int = Field(ge=1, le=45)
    periodo_letivo: str = Field(default="2026.1", min_length=6, max_length=6)
    semestre: int = Field(default=1, ge=1, le=2)
    observacoes: str | None = None


class AtividadeForaSalaRead(AtividadeForaSalaCreate):
    id: int
    professor_nome: str


class TipoAtividadeCreate(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    ativo: bool = True


class TipoAtividadeRead(TipoAtividadeCreate):
    id: int
    codigo: str

    model_config = ConfigDict(from_attributes=True)


class AlocacaoAtividadeCreate(BaseModel):
    dia_semana: str = Field(min_length=5, max_length=20)
    periodo: int = Field(ge=1, le=9)
    horario_id: int | None = None


class AlocacaoAtividadeRead(BaseModel):
    id: int
    atividade_id: int
    professor_id: int
    professor_nome: str
    tipo: str
    tipo_nome: str
    aulas_semanais: int
    dia_semana: str
    periodo: int


class OcupacaoAtividadeRead(BaseModel):
    professor_id: int
    dia_semana: str
    periodo: int
    tipo_nome: str


class AulaProfessorRead(BaseModel):
    atribuicao_id: int
    disciplina_nome: str
    turma_nome: str
    dia_semana: str
    periodo: int


class GradeIndividualProfessorRead(BaseModel):
    professor_id: int
    professor_nome: str
    periodo_letivo: str
    horario_id: int | None
    horario_nome: str | None
    aulas: list[AulaProfessorRead]
    atividades: list[AlocacaoAtividadeRead]
    conflitos: list[str]


class HorarioSalvoCreate(BaseModel):
    nome: str = Field(min_length=2, max_length=160)
    periodo_letivo: str = Field(default="2026.1", min_length=6, max_length=6)
    semestre: int = Field(ge=1, le=2)
    grade: dict[str, int]
    fixas: list[str] = []
    status: str = "rascunho"
    observacoes: str | None = None


class HorarioSalvoRead(BaseModel):
    id: int
    nome: str
    periodo_letivo: str
    semestre: int
    grade: dict[str, int]
    fixas: list[str]
    status: str
    observacoes: str | None = None
    criado_em: str


class HorarioPdfRequest(BaseModel):
    nome: str | None = None
    periodo_letivo: str = Field(default="2026.1", min_length=6, max_length=6)
    semestre: int = Field(ge=1, le=2)
    grade: dict[str, int]
    fixas: list[str] = []
    turma_id: int | None = None
    professor_id: int | None = None
