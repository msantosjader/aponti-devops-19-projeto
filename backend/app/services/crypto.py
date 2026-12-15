import os
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

_PREFIX = "enc:v1:"


def _get_or_create_key() -> bytes:
    env_key = os.getenv("TRILHO_ENCRYPTION_KEY", "").strip()
    if env_key:
        return env_key.encode("utf-8")

    key_path = Path(settings.encryption_key_path)
    if key_path.is_file():
        return key_path.read_bytes().strip()

    key = Fernet.generate_key()
    key_path.parent.mkdir(parents=True, exist_ok=True)
    key_path.write_bytes(key)
    os.chmod(key_path, 0o600)
    return key


def encrypt_secret(plaintext: str) -> str:
    """Criptografa um segredo em repouso usando Fernet."""
    if plaintext.startswith(_PREFIX):
        return plaintext
    fernet = Fernet(_get_or_create_key())
    token = fernet.encrypt(plaintext.encode("utf-8")).decode("ascii")
    return f"{_PREFIX}{token}"


def decrypt_secret(value: str) -> str:
    """Descriptografa um segredo; mantém compatibilidade com registros antigos em texto puro."""
    if not value.startswith(_PREFIX):
        return value
    raw_token = value.removeprefix(_PREFIX).encode("ascii")
    fernet = Fernet(_get_or_create_key())
    try:
        return fernet.decrypt(raw_token).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Chave de criptografia inválida para o segredo armazenado.") from exc
