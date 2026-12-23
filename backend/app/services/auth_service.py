import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.models import AuditLog, MagicLinkToken, User

MAGIC_LINK_TTL = timedelta(minutes=15)


class InvalidMagicLinkError(Exception):
    """Link inexistente, expirado, já usado ou de usuário sem acesso."""


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def find_active_user(session: AsyncSession, email: str) -> User | None:
    return await session.scalar(select(User).where(User.email == email, User.active.is_(True)))


async def create_magic_token(session: AsyncSession, email: str) -> str | None:
    """Gera um token de uso único, ou None se o e-mail não tiver acesso."""
    user = await find_active_user(session, email)
    if user is None:
        return None
    token = secrets.token_urlsafe(32)
    session.add(
        MagicLinkToken(
            user_id=user.id,
            token_hash=_hash(token),
            expires_at=datetime.now(UTC) + MAGIC_LINK_TTL,
        )
    )
    await session.commit()
    return token


async def log_in_with_magic_token(session: AsyncSession, token: str) -> User:
    now = datetime.now(UTC)
    # Validar e marcar como usado no mesmo UPDATE impede que duas requisições
    # simultâneas aproveitem o mesmo link.
    user_id = await session.scalar(
        update(MagicLinkToken)
        .where(
            MagicLinkToken.token_hash == _hash(token),
            MagicLinkToken.used_at.is_(None),
            MagicLinkToken.expires_at > now,
        )
        .values(used_at=now)
        .returning(MagicLinkToken.user_id)
        .execution_options(synchronize_session=False)
    )
    user = await session.get(User, user_id) if user_id else None
    if user is None or not user.active:
        raise InvalidMagicLinkError

    user.last_login_at = now
    session.add(
        AuditLog(actor=user.email, action="login", target=user.email, details="Login por link")
    )
    await session.commit()
    return user
