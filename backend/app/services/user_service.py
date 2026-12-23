from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog, User


class EmailAlreadyRegisteredError(Exception):
    pass


class UserNotFoundError(Exception):
    pass


class SelfLockoutError(Exception):
    """O admin tentou tirar o próprio acesso."""


async def list_users(session: AsyncSession) -> Sequence[User]:
    return (await session.scalars(select(User).order_by(User.name, User.email))).all()


async def create_user(
    session: AsyncSession, *, name: str, email: str, role: UserRole, actor: str
) -> User:
    user = User(name=name, email=email, role=role)
    session.add(user)
    session.add(
        AuditLog(actor=actor, action="user_create", target=email, details=f"Perfil {role.value}")
    )
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise EmailAlreadyRegisteredError from exc
    return user


async def ensure_initial_admin(session: AsyncSession, *, name: str, email: str) -> bool:
    """Cria o admin do .env se não houver nenhum. Devolve se criou.

    Admins revogados também contam: reiniciar a API não pode devolver um acesso retirado.
    """
    if await session.scalar(select(User.id).where(User.role == UserRole.ADMIN).limit(1)):
        return False
    try:
        await create_user(session, name=name, email=email, role=UserRole.ADMIN, actor="sistema")
    except EmailAlreadyRegisteredError:
        # Outro processo da API criou o admin ao mesmo tempo.
        return False
    return True


async def update_user(
    session: AsyncSession,
    user_id: str,
    *,
    role: UserRole | None,
    active: bool | None,
    actor: User,
) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise UserNotFoundError
    # Sem isto, o último admin poderia deixar a plataforma sem ninguém para administrá-la.
    if user.id == actor.id and (active is False or role not in (None, UserRole.ADMIN)):
        raise SelfLockoutError

    changes = []
    if role is not None and role != user.role:
        changes.append(f"perfil {user.role.value} -> {role.value}")
        user.role = role
    if active is not None and active != user.active:
        changes.append("acesso reativado" if active else "acesso revogado")
        user.active = active
    if changes:
        session.add(
            AuditLog(
                actor=actor.email,
                action="user_update",
                target=user.email,
                details=", ".join(changes),
            )
        )
        await session.commit()
    return user
