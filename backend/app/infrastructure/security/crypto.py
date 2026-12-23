from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


class CryptoError(Exception):
    """Falha ao cifrar ou decifrar um segredo."""


def _fernet() -> Fernet:
    key = settings.encryption_key.get_secret_value()
    if not key:
        raise CryptoError("ENCRYPTION_KEY não configurada. Veja o backend/.env.example.")
    return Fernet(key)


def encrypt_secret(plain: str) -> str:
    """Cifra um segredo para gravação em repouso."""
    return _fernet().encrypt(plain.encode()).decode("ascii")


def decrypt_secret(cipher: str) -> str:
    """Decifra um valor gerado por `encrypt_secret`."""
    try:
        return _fernet().decrypt(cipher.encode()).decode()
    except InvalidToken as exc:
        raise CryptoError("Segredo corrompido ou cifrado com outra ENCRYPTION_KEY.") from exc
