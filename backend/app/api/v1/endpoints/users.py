from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.v1.deps import SessionDep, require_role
from app.api.v1.schemas import UserCreate, UserResponse, UserUpdate
from app.domain.enums import UserRole
from app.infrastructure.db.models import User
from app.services import user_service

AdminDep = Annotated[User, Depends(require_role(UserRole.ADMIN))]

router = APIRouter(prefix="/users", tags=["Usuários"])


@router.get("", response_model=list[UserResponse])
async def list_users(session: SessionDep, _admin: AdminDep):
    return await user_service.list_users(session)


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(request: UserCreate, session: SessionDep, admin: AdminDep):
    try:
        return await user_service.create_user(
            session, name=request.name, email=request.email, role=request.role, actor=admin.email
        )
    except user_service.EmailAlreadyRegisteredError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Já existe um usuário com este e-mail."
        ) from None


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(user_id: str, request: UserUpdate, session: SessionDep, admin: AdminDep):
    """Altera o perfil e/ou ativa e revoga o acesso."""
    try:
        return await user_service.update_user(
            session, user_id, role=request.role, active=request.active, actor=admin
        )
    except user_service.UserNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuário não encontrado.") from None
    except user_service.SelfLockoutError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Peça a outro admin para alterar o seu próprio acesso."
        ) from None
