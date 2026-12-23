from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import APIRouter, HTTPException, status

from app.api.v1.deps import CurrentUserDep, DeveloperDep, SessionDep
from app.api.v1.schemas import (
    SECRET_MASK,
    AppCreate,
    AppEnvironmentCreate,
    ApplicationResponse,
    EnvVarResponse,
    EnvVarSave,
)
from app.domain.enums import EnvironmentName
from app.domain.permissions import can_change_environment
from app.infrastructure.db.models import EnvVar, User
from app.services import app_service
from app.services.github_service import IntegrationNotConfiguredError

router = APIRouter(prefix="/apps", tags=["Aplicações"])


def _check_permission(user: User, environment: EnvironmentName) -> None:
    if not can_change_environment(user.role, environment):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, f"Seu perfil não pode alterar o ambiente {environment}."
        )


@contextmanager
def _http_errors() -> Iterator[None]:
    try:
        yield
    except app_service.NotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from None
    except app_service.ConflictError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from None
    except app_service.InvalidAppError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from None
    except IntegrationNotConfiguredError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Configure a integração com o GitHub antes."
        ) from None


def _to_config(request: AppEnvironmentCreate) -> app_service.EnvironmentConfig:
    return app_service.EnvironmentConfig(
        environment=request.environment,
        server_id=request.server_id,
        branch=request.branch,
        domain=request.domain,
        port=request.port,
        health_path=request.health_path,
    )


def _to_response(env_var: EnvVar) -> EnvVarResponse:
    response = EnvVarResponse.model_validate(env_var)
    if env_var.is_secret:
        response.value = SECRET_MASK
    return response


@router.get("", response_model=list[ApplicationResponse])
async def list_apps(session: SessionDep, _user: CurrentUserDep):
    return await app_service.list_apps(session)


@router.post("", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
async def create_app(request: AppCreate, session: SessionDep, user: DeveloperDep):
    """Cadastra a aplicação com o primeiro ambiente."""
    _check_permission(user, request.environment)
    with _http_errors():
        return await app_service.create_app(
            session,
            name=request.name,
            stack=request.stack,
            repo_full_name=request.repo_full_name,
            config=_to_config(request),
            actor=user.email,
        )


@router.get("/{app_id}", response_model=ApplicationResponse)
async def get_app(app_id: str, session: SessionDep, _user: CurrentUserDep):
    with _http_errors():
        return await app_service.get_app(session, app_id)


@router.post(
    "/{app_id}/envs", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED
)
async def add_environment(
    app_id: str, request: AppEnvironmentCreate, session: SessionDep, user: DeveloperDep
):
    _check_permission(user, request.environment)
    with _http_errors():
        return await app_service.add_environment(
            session, app_id, _to_config(request), actor=user.email
        )


@router.get("/{app_id}/envs/{environment}/vars")
async def list_env_vars(
    app_id: str, environment: EnvironmentName, session: SessionDep, _user: CurrentUserDep
) -> list[EnvVarResponse]:
    """Variáveis do ambiente. O valor das secretas vem sempre mascarado."""
    with _http_errors():
        env_vars = await app_service.list_env_vars(session, app_id, environment)
    return [_to_response(env_var) for env_var in env_vars]


@router.post("/{app_id}/envs/{environment}/vars")
async def save_env_var(
    app_id: str,
    environment: EnvironmentName,
    request: EnvVarSave,
    session: SessionDep,
    user: DeveloperDep,
) -> EnvVarResponse:
    """Cria a variável ou substitui o valor, se a chave já existir. Vale no próximo deploy."""
    _check_permission(user, environment)
    with _http_errors():
        env_var = await app_service.save_env_var(
            session,
            app_id,
            environment,
            key=request.key,
            value=request.value,
            is_secret=request.is_secret,
            actor=user.email,
        )
    return _to_response(env_var)


@router.delete("/{app_id}/envs/{environment}/vars/{var_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_env_var(
    app_id: str,
    environment: EnvironmentName,
    var_id: str,
    session: SessionDep,
    user: DeveloperDep,
) -> None:
    _check_permission(user, environment)
    with _http_errors():
        await app_service.delete_env_var(session, app_id, environment, var_id, actor=user.email)
