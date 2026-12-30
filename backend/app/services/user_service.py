from collections.abc import Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog, JobTitle, User
from app.services.job_title_service import get_job_title


class EmailAlreadyRegisteredError(Exception):
    pass


class UserNotFoundError(Exception):
    pass


class SelfLockoutError(Exception):
    """O admin tentou tirar o próprio acesso."""


async def list_users(session: AsyncSession) -> Sequence[User]:
    return (await session.scalars(select(User).order_by(User.name, User.email))).all()


async def create_user(
    session: AsyncSession,
    *,
    name: str,
    email: str,
    role: UserRole,
    actor: str,
    phone: str | None = None,
    job_title_id: str | None = None,
) -> User:
    user = User(
        name=name,
        email=email,
        phone=phone,
        role=role,
        job_title=await _find_job_title(session, job_title_id),
    )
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
    session: AsyncSession, user_id: str, changes: dict[str, Any], *, actor: User
) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise UserNotFoundError
    # Sem isto, o último admin poderia deixar a plataforma sem ninguém para administrá-la.
    loses_access = changes.get("active") is False or changes.get("role", user.role) != user.role
    if user.id == actor.id and loses_access:
        raise SelfLockoutError

    changes = dict(changes)
    if "job_title_id" in changes:
        changes["job_title"] = await _find_job_title(session, changes.pop("job_title_id"))

    details = []
    for field, value in changes.items():
        previous = getattr(user, field)
        if value == previous:
            continue
        setattr(user, field, value)
        details.append(_describe_change(field, previous, value))
    if details:
        session.add(
            AuditLog(
                actor=actor.email,
                action="user_update",
                target=user.email,
                details=", ".join(details),
            )
        )
        await session.commit()
    return user


async def _find_job_title(session: AsyncSession, job_title_id: str | None) -> JobTitle | None:
    return await get_job_title(session, job_title_id) if job_title_id is not None else None


def _describe_change(field: str, previous: Any, value: Any) -> str:
    match field:
        case "role":
            return f"perfil {previous.value} -> {value.value}"
        case "active":
            return "acesso reativado" if value else "acesso revogado"
        case "job_title":
            return f"cargo {value.name}" if value else "cargo removido"
        case "phone":
            return "telefone alterado"  # dado pessoal: o número não vai para a auditoria
        case _:
            return f"{field} alterado"
