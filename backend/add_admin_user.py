#!/usr/bin/env python3
"""Script para adicionar usuário admin ao banco de dados"""

import hashlib
from datetime import datetime
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models.usuario import Usuario
from app.db.session import Base
from app.core.config import settings

def hash_senha(senha: str) -> str:
    return hashlib.sha256(senha.encode()).hexdigest()

def main():
    # Criar engine e tabelas
    engine = create_engine(settings.database_url)
    Base.metadata.create_all(bind=engine)
    
    # Criar sessão
    db = Session(engine)
    
    try:
        # Verificar se o usuário já existe
        usuario_existente = db.query(Usuario).filter(
            Usuario.email == "admin@gvt.com"
        ).first()
        
        if usuario_existente:
            print(f"✓ Usuário {usuario_existente.email} já existe")
            print(f"  Nome: {usuario_existente.nome}")
            print(f"  Criado em: {usuario_existente.criado_em}")
            # Atualizar senha
            usuario_existente.senha = hash_senha("admin1234")
            db.commit()
            print(f"✓ Senha atualizada para: admin1234")
        else:
            # Criar novo usuário
            novo_usuario = Usuario(
                nome="Coordenador",
                email="admin@gvt.com",
                senha=hash_senha("admin1234"),
                criado_em=datetime.utcnow(),
                ativo=True
            )
            db.add(novo_usuario)
            db.commit()
            print("✓ Usuário admin criado com sucesso!")
            print(f"  Email: admin@gvt.com")
            print(f"  Senha: admin1234")
            print(f"  Nome: Coordenador")
            
    except Exception as e:
        print(f"✗ Erro ao criar usuário: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    main()
