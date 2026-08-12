from app.models.atividade_fora_sala import AtividadeForaSala
from app.models.atribuicao import Atribuicao
from app.models.curso import Curso
from app.models.disciplina import Disciplina
from app.models.grade import AulaAlocada, HorarioSalvo
from app.models.matriz_curricular import MatrizCurricularItem
from app.models.professor import Professor
from app.models.restricao import RestricaoProfessor
from app.models.turma import Turma

__all__ = [
    "AtividadeForaSala",
    "Atribuicao",
    "AulaAlocada",
    "Curso",
    "Disciplina",
    "HorarioSalvo",
    "MatrizCurricularItem",
    "Professor",
    "RestricaoProfessor",
    "Turma",
]
