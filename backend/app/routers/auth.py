from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status
import jwt
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.passwords import hash_senha, verificar_senha
from app.db.session import get_db
from app.models.usuario import Usuario

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    email: str
    senha: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    usuario_nome: str
    usuario_perfil: str


class UsuarioCreate(BaseModel):
    nome: str
    email: str
    senha: str
    perfil: str = "comum"


class UsuarioUpdate(BaseModel):
    nome: str
    email: str
    perfil: str = "comum"
    ativo: bool = True
    senha: str | None = None


class UsuarioRead(BaseModel):
    id: int
    nome: str
    email: str
    perfil: str
    ativo: bool
    criado_em: datetime


def criar_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(days=7))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm="HS256")


def usuario_atual(
    authorization: str | None = Header(default=None),
    token_horario: str | None = Header(default=None, alias="X-Horario-Token"),
    db: Session = Depends(get_db),
) -> Usuario:
    # Keep Authorization available for the portal's HTTP Basic authentication.
    token = token_horario
    if token is None and authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ")
    if not token or not token.strip():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token nao fornecido")
    try:
        payload = jwt.decode(token.strip(), settings.SECRET_KEY, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expirado")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token invalido")

    usuario = db.get(Usuario, payload.get("id"))
    if usuario is None or not usuario.ativo:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario invalido")
    db.expunge(usuario)
    db.rollback()
    return usuario


def exigir_admin(usuario: Usuario = Depends(usuario_atual)) -> Usuario:
    if usuario.perfil != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito ao administrador")
    return usuario


def _normalizar_perfil(perfil: str) -> str:
    if perfil not in {"admin", "comum"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Perfil invalido")
    return perfil


@router.post("/login", response_model=LoginResponse)
def login(request: LoginRequest, db: Session = Depends(get_db)) -> LoginResponse:
    usuario = db.query(Usuario).filter(func.lower(Usuario.email) == func.lower(request.email)).first()
    valida, precisa_atualizar = verificar_senha(request.senha, usuario.senha) if usuario else (False, False)
    if usuario is None or not valida:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email ou senha invalidos")
    if not usuario.ativo:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario inativo")

    if precisa_atualizar:
        alterados = db.query(Usuario).filter(
            Usuario.id == usuario.id, Usuario.senha == usuario.senha, Usuario.ativo.is_(True)
        ).update({Usuario.senha: hash_senha(request.senha)}, synchronize_session=False)
        if not alterados:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Entre novamente")
        db.commit()

    token = criar_token({"sub": usuario.email, "id": usuario.id, "perfil": usuario.perfil})
    return LoginResponse(access_token=token, usuario_nome=usuario.nome, usuario_perfil=usuario.perfil)


@router.get("/me", response_model=UsuarioRead)
async def me(usuario: Usuario = Depends(usuario_atual)) -> Usuario:
    return usuario


@router.get("/usuarios", response_model=list[UsuarioRead])
async def listar_usuarios(db: Session = Depends(get_db), _: Usuario = Depends(exigir_admin)) -> list[Usuario]:
    return db.query(Usuario).order_by(Usuario.nome).all()


@router.post("/usuarios", response_model=UsuarioRead, status_code=status.HTTP_201_CREATED)
def criar_usuario(request: UsuarioCreate, db: Session = Depends(get_db), _: Usuario = Depends(exigir_admin)) -> Usuario:
    usuario_existente = db.query(Usuario).filter(func.lower(Usuario.email) == func.lower(request.email)).first()
    if usuario_existente:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email ja cadastrado")

    novo_usuario = Usuario(
        nome=request.nome,
        email=request.email,
        senha=hash_senha(request.senha),
        perfil=_normalizar_perfil(request.perfil),
        ativo=True,
        criado_em=datetime.utcnow(),
    )
    db.add(novo_usuario)
    db.commit()
    db.refresh(novo_usuario)
    return novo_usuario


@router.put("/usuarios/{usuario_id}", response_model=UsuarioRead)
def atualizar_usuario(
    usuario_id: int,
    request: UsuarioUpdate,
    db: Session = Depends(get_db),
    admin: Usuario = Depends(exigir_admin),
) -> Usuario:
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario nao encontrado")

    usuario_existente = (
        db.query(Usuario)
        .filter(func.lower(Usuario.email) == func.lower(request.email), Usuario.id != usuario_id)
        .first()
    )
    if usuario_existente:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email ja cadastrado")
    if usuario.id == admin.id and request.perfil != "admin":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Voce nao pode remover seu proprio perfil admin")
    if usuario.id == admin.id and not request.ativo:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Voce nao pode desativar seu proprio usuario")

    usuario.nome = request.nome
    usuario.email = request.email
    usuario.perfil = _normalizar_perfil(request.perfil)
    usuario.ativo = request.ativo
    if request.senha:
        usuario.senha = hash_senha(request.senha)
    db.commit()
    db.refresh(usuario)
    return usuario


@router.post("/register", response_model=LoginResponse)
def register(request: UsuarioCreate, db: Session = Depends(get_db)) -> LoginResponse:
    if db.query(Usuario).count() > 0:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cadastro aberto desativado. Peca a um admin para criar usuario.",
        )

    novo_usuario = Usuario(
        nome=request.nome,
        email=request.email,
        senha=hash_senha(request.senha),
        perfil="admin",
        ativo=True,
        criado_em=datetime.utcnow(),
    )
    db.add(novo_usuario)
    db.commit()
    db.refresh(novo_usuario)
    token = criar_token({"sub": novo_usuario.email, "id": novo_usuario.id, "perfil": novo_usuario.perfil})
    return LoginResponse(access_token=token, usuario_nome=novo_usuario.nome, usuario_perfil=novo_usuario.perfil)


@router.post("/verify")
async def verify_token(token: str | None = None) -> dict[str, str | bool]:
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token nao fornecido")
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
        email = payload.get("sub")
        if email is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token invalido")
        return {"email": email, "valid": True}
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expirado")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token invalido")
