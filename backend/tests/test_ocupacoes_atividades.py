import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db import base
from app.db.session import Base
from app.models.atividade_fora_sala import AtividadeForaSala
from app.models.atribuicao import Atribuicao
from app.models.curso import Curso
from app.models.disciplina import Disciplina
from app.models.grade import HorarioSalvo
from app.models.professor import Professor
from app.models.tipo_atividade import TipoAtividade
from app.models.turma import Turma
from app.routers.cadastros import (
    alocar_atividade_professor,
    atualizar_horario,
    listar_ocupacoes_atividades,
    obter_grade_individual_professor,
    salvar_horario,
)
from app.schemas import AlocacaoAtividadeCreate, HorarioSalvoCreate


class OcupacoesAtividadesTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.addCleanup(self.db.close)
        self.db.add_all([
            Professor(id=1, nome="Professor 1", tipo="base_comum"),
            Professor(id=2, nome="Professor 2", tipo="base_comum"),
            Curso(id=1, nome="Redes", sigla="R"),
            Turma(id=1, ano=1, nome="Redes", curso_id=1),
            Disciplina(id=1, nome="Historia", base_curricular="comum"),
            TipoAtividade(codigo="projeto", nome="Projeto da escola", ativo=False),
            AtividadeForaSala(id=1, professor_id=1, tipo="projeto", aulas_semanais=2, periodo_letivo="2027.1"),
            Atribuicao(id=1, professor_id=1, turma_id=1, disciplina_id=1, aulas_semanais=1, periodo_letivo="2027.1"),
            Atribuicao(id=2, professor_id=2, turma_id=1, disciplina_id=1, aulas_semanais=1, periodo_letivo="2027.1"),
        ])
        self.db.commit()

    def horario(self, slot="1-Terca-3", atribuicao=1, periodo="2027.1"):
        return HorarioSalvoCreate(
            nome="Horario de teste", periodo_letivo=periodo, semestre=int(periodo[-1]),
            grade={slot: atribuicao}, fixas=[slot],
        )

    def alocar(self, aula=3):
        return alocar_atividade_professor(1, AlocacaoAtividadeCreate(dia_semana="Terca", periodo=aula), self.db)

    def test_grade_individual_primeiro(self):
        self.assertEqual(listar_ocupacoes_atividades("2027.1", self.db), [])
        self.alocar()
        ocupacao, = listar_ocupacoes_atividades("2027.1", self.db)
        self.assertEqual((ocupacao.professor_id, ocupacao.dia_semana, ocupacao.periodo, ocupacao.tipo_nome),
                         (1, "Terca", 3, "Projeto da escola"))
        self.assertEqual(listar_ocupacoes_atividades("2027.2", self.db), [])
        with self.assertRaises(HTTPException) as erro:
            salvar_horario(self.horario(), self.db)
        self.assertEqual(erro.exception.status_code, 409)
        self.assertEqual(self.db.query(HorarioSalvo).count(), 0)
        self.assertEqual(salvar_horario(self.horario(atribuicao=2), self.db).grade, {"1-Terca-3": 2})

    def test_grade_geral_primeiro(self):
        salvo = salvar_horario(self.horario(), self.db)
        with self.assertRaises(HTTPException) as erro:
            self.alocar()
        self.assertEqual(erro.exception.status_code, 400)
        self.alocar(aula=4)
        with self.assertRaises(HTTPException) as erro:
            atualizar_horario(salvo.id, self.horario(slot="1-Terca-4"), self.db)
        self.assertEqual(erro.exception.status_code, 409)
        self.assertEqual(self.db.get(HorarioSalvo, salvo.id).grade, {"1-Terca-3": 1})

    def test_trocar_referencia_muda_aulas_sem_mover_atividades(self):
        oficial = salvar_horario(
            self.horario().model_copy(update={"nome": "Oficial", "status": "oficial"}), self.db
        )
        rascunho = salvar_horario(
            self.horario(slot="1-Terca-4").model_copy(update={"nome": "Rascunho"}), self.db
        )
        with self.assertRaises(HTTPException) as erro:
            alocar_atividade_professor(
                1, AlocacaoAtividadeCreate(dia_semana="Terca", periodo=4, horario_id=rascunho.id), self.db
            )
        self.assertEqual(erro.exception.status_code, 400)
        atividade = self.alocar(aula=4)

        automatico = obter_grade_individual_professor(1, "2027.1", None, self.db)
        escolhido = obter_grade_individual_professor(1, "2027.1", rascunho.id, self.db)
        self.assertEqual((automatico.horario_id, escolhido.horario_id), (oficial.id, rascunho.id))
        self.assertEqual(([a.periodo for a in automatico.aulas], [a.periodo for a in escolhido.aulas]), ([3], [4]))
        self.assertEqual(automatico.atividades, escolhido.atividades)
        self.assertEqual([a.id for a in escolhido.atividades], [atividade.id])
        self.assertFalse(automatico.conflitos)
        self.assertTrue(escolhido.conflitos)

        with self.assertRaises(HTTPException) as erro:
            obter_grade_individual_professor(1, "2027.2", rascunho.id, self.db)
        self.assertEqual(erro.exception.status_code, 400)
