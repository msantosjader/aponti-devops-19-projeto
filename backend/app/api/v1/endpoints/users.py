from fastapi import APIRouter, HTTPException, status

from app.api.v1.deps import AdminDep, SessionDep
from app.api.v1.schemas import UserCreate, UserResponse, UserUpdate
from app.services import user_service
from app.services.job_title_service import JobTitleNotFoundError

router = APIRouter(prefix="/users", tags=["Usuários"])


def _unknown_job_title() -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Cargo não encontrado.")


@router.get("", response_model=list[UserResponse])
async def list_users(session: SessionDep, _admin: AdminDep):
    return await user_service.list_users(session)


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(request: UserCreate, session: SessionDep, admin: AdminDep):
    try:
        return await user_service.create_user(session, **request.model_dump(), actor=admin.email)
    except user_service.EmailAlreadyRegisteredError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Já existe um usuário com este e-mail."
        ) from None
    except JobTitleNotFoundError:
        raise _unknown_job_title() from None


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(user_id: str, request: UserUpdate, session: SessionDep, admin: AdminDep):
    """Altera dados, cargo e perfil, e ativa ou revoga o acesso."""
    try:
        return await user_service.update_user(
            session, user_id, request.model_dump(exclude_unset=True), actor=admin
        )
    except user_service.UserNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuário não encontrado.") from None
    except JobTitleNotFoundError:
        raise _unknown_job_title() from None
    except user_service.SelfLockoutError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Peça a outro admin para alterar o seu próprio acesso."
        ) from None
