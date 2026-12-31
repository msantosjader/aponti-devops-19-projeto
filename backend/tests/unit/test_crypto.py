import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from app.core.config import settings
from app.infrastructure.security.crypto import CryptoError, decrypt_secret, encrypt_secret


def use_key(monkeypatch, key: str) -> None:
    monkeypatch.setattr(settings, "encryption_key", SecretStr(key))


@pytest.fixture(autouse=True)
def encryption_key(monkeypatch):
    use_key(monkeypatch, Fernet.generate_key().decode())


def test_cipher_text_differs_from_plain_text():
    assert "valor-sensivel" not in encrypt_secret("valor-sensivel")


@pytest.mark.parametrize("plain", ["valor-sensivel", "", "acentuação ✓", "linha1\nlinha2\n"])
def test_decrypt_restores_original(plain):
    assert decrypt_secret(encrypt_secret(plain)) == plain


def test_same_plain_text_yields_different_cipher_texts():
    assert encrypt_secret("valor") != encrypt_secret("valor")


def test_decrypt_with_another_key_fails(monkeypatch):
    cipher = encrypt_secret("valor")
    use_key(monkeypatch, Fernet.generate_key().decode())

    with pytest.raises(CryptoError):
        decrypt_secret(cipher)


def test_decrypt_rejects_value_that_was_never_encrypted():
    with pytest.raises(CryptoError):
        decrypt_secret("texto-puro")


def test_missing_key_explains_what_to_configure(monkeypatch):
    use_key(monkeypatch, "")

    with pytest.raises(CryptoError, match="ENCRYPTION_KEY"):
        encrypt_secret("valor")
