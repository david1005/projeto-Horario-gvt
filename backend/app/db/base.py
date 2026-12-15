from app.models.atividade_fora_sala import AtividadeForaSala
from app.models.alocacao_atividade import AlocacaoAtividadeProfessor
from app.models.atribuicao import Atribuicao
from app.models.curso import Curso
from app.models.disciplina import Disciplina
from app.models.grade import AulaAlocada, HorarioSalvo
from app.models.matriz_curricular import MatrizCurricularItem
from app.models.periodo_letivo import PeriodoLetivo
from app.models.professor import Professor
from app.models.restricao import RestricaoProfessor
from app.models.turma import Turma
from app.models.tipo_atividade import TipoAtividade
from app.models.versao_matriz import ComponenteMatrizCurricular, VersaoMatrizCurricular

__all__ = [
    "AtividadeForaSala",
    "AlocacaoAtividadeProfessor",
    "Atribuicao",
    "AulaAlocada",
    "Curso",
    "Disciplina",
    "HorarioSalvo",
    "MatrizCurricularItem",
    "PeriodoLetivo",
    "Professor",
    "RestricaoProfessor",
    "Turma",
    "TipoAtividade",
    "ComponenteMatrizCurricular",
    "VersaoMatrizCurricular",
]
