import hashlib
import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.passwords import hash_senha, verificar_senha
from app.models.usuario import Usuario
from app.routers.auth import LoginRequest, login


class PasswordTests(unittest.TestCase):
    senha = "uma-senha-de-teste"

    def setUp(self):
        self.engine = create_engine("sqlite://")
        self.addCleanup(self.engine.dispose)
        Usuario.__table__.create(self.engine)
        self.db = Session(self.engine)
        self.addCleanup(self.db.close)
        self.legado = hashlib.sha256(self.senha.encode()).hexdigest()
        self.usuario = Usuario(nome="Teste", email="teste@example.test", senha=self.legado, ativo=True)
        self.db.add(self.usuario)
        self.db.commit()

    def entrar(self, senha):
        return login(LoginRequest(email="teste@example.test", senha=senha), self.db)

    def test_new_hash_uses_argon2id_and_random_salt(self):
        hash_salvo = hash_senha(self.senha)
        self.assertTrue(hash_salvo.startswith("$argon2id$"))
        self.assertNotEqual(hash_salvo, hash_senha(self.senha))
        self.assertEqual(verificar_senha(self.senha, hash_salvo), (True, False))
        self.assertEqual(verificar_senha("incorreta", hash_salvo), (False, False))

    def test_legacy_login_migrates_the_hash_once(self):
        self.assertTrue(self.entrar(self.senha).access_token)
        self.db.refresh(self.usuario)
        migrado = self.usuario.senha
        self.assertTrue(migrado.startswith("$argon2id$"))
        self.assertTrue(self.entrar(self.senha).access_token)
        self.db.refresh(self.usuario)
        self.assertEqual(self.usuario.senha, migrado)

    def test_wrong_password_does_not_modify_legacy_hash(self):
        with self.assertRaises(HTTPException) as erro:
            self.entrar("incorreta")
        self.assertEqual(erro.exception.status_code, 401)
        self.db.refresh(self.usuario)
        self.assertEqual(self.usuario.senha, self.legado)

    def test_inactive_user_is_not_migrated(self):
        self.usuario.ativo = False
        self.db.commit()
        with self.assertRaises(HTTPException) as erro:
            self.entrar(self.senha)
        self.assertEqual(erro.exception.status_code, 401)
        self.db.refresh(self.usuario)
        self.assertEqual(self.usuario.senha, self.legado)
