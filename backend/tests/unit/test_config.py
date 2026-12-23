import pytest
from cryptography.fernet import Fernet
from pydantic import ValidationError

from app.core.config import Settings

STRONG_JWT_SECRET = "x" * 32


def make_settings(**values) -> Settings:
    """Ignora o .env local para o teste depender só dos valores informados."""
    return Settings(_env_file=None, **values)


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch):
    for name in Settings.model_fields:
        monkeypatch.delenv(name.upper(), raising=False)


def test_dev_starts_without_secrets():
    settings = make_settings()

    assert settings.app_env == "dev"
    assert settings.database_url == "sqlite+aiosqlite:///./aponti.db"


@pytest.mark.parametrize("missing", ["jwt_secret", "encryption_key"])
def test_prod_refuses_to_start_without_required_secret(missing):
    values = {
        "jwt_secret": STRONG_JWT_SECRET,
        "encryption_key": Fernet.generate_key().decode(),
    }
    del values[missing]

    with pytest.raises(ValidationError, match=missing.upper()):
        make_settings(app_env="prod", **values)


def test_prod_refuses_short_jwt_secret():
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        make_settings(
            app_env="prod",
            jwt_secret="curto",
            encryption_key=Fernet.generate_key().decode(),
        )


def test_prod_starts_with_all_secrets():
    settings = make_settings(
        app_env="prod",
        jwt_secret=STRONG_JWT_SECRET,
        encryption_key=Fernet.generate_key().decode(),
    )

    assert settings.app_env == "prod"


def test_rejects_malformed_encryption_key():
    with pytest.raises(ValidationError, match="ENCRYPTION_KEY"):
        make_settings(encryption_key="nao-e-uma-chave-fernet")


def test_secrets_do_not_leak_in_repr():
    settings = make_settings(jwt_secret=STRONG_JWT_SECRET, smtp_password="senha-smtp")

    assert STRONG_JWT_SECRET not in repr(settings)
    assert "senha-smtp" not in repr(settings)
