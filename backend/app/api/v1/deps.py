from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.enums import EnvironmentName, UserRole
from app.domain.permissions import can_change_environment
from app.infrastructure.db.models import User
from app.infrastructure.db.session import get_session
from app.infrastructure.security.jwt import InvalidTokenError, read_subject
from app.services.auth_service import find_active_user

SessionDep = Annotated[AsyncSession, Depends(get_session)]

bearer = HTTPBearer(auto_error=False)


async def get_current_user(
    session: SessionDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    """Usuário do JWT, lido do banco: revogar acesso ou mudar o perfil vale na hora."""
    unauthorized = HTTPException(
        status.HTTP_401_UNAUTHORIZED,
        "Sessão inválida ou expirada. Entre novamente.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None:
        raise unauthorized
    try:
        email = read_subject(credentials.credentials)
    except InvalidTokenError:
        raise unauthorized from None
    user = await find_active_user(session, email)
    if user is None:
        raise unauthorized
    return user


def require_role(*roles: UserRole) -> Callable[[User], Awaitable[User]]:
    """Uso: `Annotated[User, Depends(require_role(UserRole.ADMIN))]`."""

    async def check_role(user: Annotated[User, Depends(get_current_user)]) -> User:
        if user.role not in roles:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "Seu perfil não tem permissão para esta ação."
            )
        return user

    return check_role


def check_environment_permission(user: User, environment: EnvironmentName) -> None:
    if not can_change_environment(user.role, environment):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, f"Seu perfil não pode alterar o ambiente {environment}."
        )


CurrentUserDep = Annotated[User, Depends(get_current_user)]
AdminDep = Annotated[User, Depends(require_role(UserRole.ADMIN))]
DeveloperDep = Annotated[User, Depends(require_role(UserRole.ADMIN, UserRole.DEVELOPER))]
