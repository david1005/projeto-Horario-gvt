import unittest

from fastapi import FastAPI
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models.usuario import Usuario
from app.routers.auth import criar_token, router, usuario_atual


class AuthPortalTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Usuario.__table__.create(engine)
        self.db = Session(engine)
        self.addCleanup(self.db.close)
        self.db.add(Usuario(id=1, nome="Coordenação", email="teste@example.test", senha="nao-usada", ativo=True))
        self.db.commit()
        self.token = criar_token({"id": 1, "sub": "teste@example.test"})

    def test_header_do_horario_coexiste_com_basic_auth(self):
        usuario = usuario_atual(authorization="Basic teste", token_horario=self.token, db=self.db)
        self.assertEqual(usuario.id, 1)

    def test_bearer_antigo_permanece_compativel(self):
        usuario = usuario_atual(authorization=f"Bearer {self.token}", token_horario=None, db=self.db)
        self.assertEqual(usuario.id, 1)

    def test_basic_auth_sozinho_e_token_invalido_sao_recusados(self):
        for authorization, token in [("Basic teste", None), (f"Bearer {self.token}", "invalido")]:
            with self.subTest(token=token), self.assertRaises(HTTPException) as erro:
                usuario_atual(authorization=authorization, token_horario=token, db=self.db)
            self.assertEqual(erro.exception.status_code, 401)

    def test_fastapi_declara_os_dois_headers(self):
        app = FastAPI()
        app.include_router(router)
        params = app.openapi()["paths"]["/api/auth/me"]["get"]["parameters"]
        self.assertEqual({p["name"].lower() for p in params}, {"authorization", "x-horario-token"})
