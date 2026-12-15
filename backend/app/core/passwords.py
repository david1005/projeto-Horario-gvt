import hashlib
import hmac
import re

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError


_hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1, type=Type.ID)
_sha256_legado = re.compile(r"[0-9a-f]{64}")


def hash_senha(senha: str) -> str:
    return _hasher.hash(senha)


def verificar_senha(senha: str, hash_salvo: str) -> tuple[bool, bool]:
    """Return whether the password matches and whether to replace its hash."""
    if _sha256_legado.fullmatch(hash_salvo):
        valida = hmac.compare_digest(hashlib.sha256(senha.encode()).hexdigest(), hash_salvo)
        return valida, valida

    if not hash_salvo.startswith("$argon2id$"):
        return False, False
    try:
        _hasher.verify(hash_salvo, senha)
        return True, _hasher.check_needs_rehash(hash_salvo)
    except (InvalidHashError, VerificationError):
        return False, False
