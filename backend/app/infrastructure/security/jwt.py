from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import settings
from app.domain.enums import UserRole

ALGORITHM = "HS256"
ACCESS_TOKEN_TTL = timedelta(hours=8)


class InvalidTokenError(Exception):
    """JWT expirado, adulterado ou incompleto."""


def _secret() -> str:
    secret = settings.jwt_secret.get_secret_value()
    if not secret:
        raise RuntimeError("JWT_SECRET não configurado. Veja o backend/.env.example.")
    return secret


def create_access_token(email: str, role: UserRole) -> str:
    now = datetime.now(UTC)
    claims = {"sub": email, "role": role.value, "iat": now, "exp": now + ACCESS_TOKEN_TTL}
    return jwt.encode(claims, _secret(), algorithm=ALGORITHM)


def read_subject(token: str) -> str:
    """Valida o JWT e devolve o e-mail do dono."""
    try:
        claims = jwt.decode(
            token, _secret(), algorithms=[ALGORITHM], options={"require": ["exp", "sub"]}
        )
    except jwt.InvalidTokenError as exc:
        raise InvalidTokenError from exc
    return claims["sub"]
