from datetime import UTC, datetime, timedelta

import jwt
import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.domain.enums import UserRole
from app.infrastructure.security.jwt import InvalidTokenError, create_access_token, read_subject

SECRET = "segredo-de-teste-" + "x" * 32


@pytest.fixture(autouse=True)
def jwt_secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", SecretStr(SECRET))


def encode(claims: dict, secret: str = SECRET) -> str:
    return jwt.encode(claims, secret, algorithm="HS256")


def test_token_carries_email_and_role():
    claims = jwt.decode(
        create_access_token("ana@example.com", UserRole.ADMIN), SECRET, algorithms=["HS256"]
    )

    assert (claims["sub"], claims["role"]) == ("ana@example.com", "admin")
    assert claims["exp"] > datetime.now(UTC).timestamp()


def test_reads_subject_of_own_token():
    assert read_subject(create_access_token("ana@example.com", UserRole.ADMIN)) == "ana@example.com"


def test_rejects_expired_forged_and_incomplete_tokens():
    future = datetime.now(UTC) + timedelta(hours=1)
    past = datetime.now(UTC) - timedelta(seconds=1)
    unsigned = jwt.encode({"sub": "a@b.com", "exp": future}, "", algorithm="none")

    for token in (
        encode({"sub": "a@b.com", "exp": past}),
        encode({"sub": "a@b.com", "exp": future}, "outro-segredo-" + "y" * 32),
        encode({"sub": "a@b.com"}),
        encode({"exp": future}),
        unsigned,
    ):
        with pytest.raises(InvalidTokenError):
            read_subject(token)


def test_missing_secret_explains_what_to_configure(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", SecretStr(""))

    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        create_access_token("ana@example.com", UserRole.ADMIN)
