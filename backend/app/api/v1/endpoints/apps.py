from fastapi import APIRouter, status

from app.api.v1.deps import (
    CurrentUserDep,
    DeveloperDep,
    SessionDep,
    check_environment_permission,
)
from app.api.v1.errors import http_errors
from app.api.v1.schemas import (
    SECRET_MASK,
    AppCreate,
    AppEnvironmentCreate,
    AppEnvironmentUpdate,
    ApplicationResponse,
    AppUpdate,
    EnvVarResponse,
    EnvVarSave,
)
from app.domain.enums import EnvironmentName
from app.infrastructure.db.models import EnvVar
from app.services import app_service, removal_service

router = APIRouter(prefix="/apps", tags=["Aplicações"])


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
    check_environment_permission(user, request.environment)
    with http_errors():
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
    with http_errors():
        return await app_service.get_app(session, app_id)


@router.post(
    "/{app_id}/envs", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED
)
async def add_environment(
    app_id: str, request: AppEnvironmentCreate, session: SessionDep, user: DeveloperDep
):
    check_environment_permission(user, request.environment)
    with http_errors():
        return await app_service.add_environment(
            session, app_id, _to_config(request), actor=user.email
        )


@router.patch("/{app_id}", response_model=ApplicationResponse)
async def update_app(app_id: str, request: AppUpdate, session: SessionDep, user: DeveloperDep):
    with http_errors():
        return await app_service.update_app(session, app_id, stack=request.stack, actor=user.email)


@router.delete("/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_app(
    app_id: str, session: SessionDep, user: DeveloperDep, force: bool = False
) -> None:
    """Remove a aplicação, os containers e o histórico de deploys.

    Se uma VPS não responder, nada é excluído. Com `force=true`, exclui mesmo assim, e o
    container pode continuar rodando nela.
    """
    with http_errors():
        app = await app_service.get_app(session, app_id)
        for env in app.environments:
            check_environment_permission(user, env.environment)
        await removal_service.delete_app(session, app, force=force, actor=user.email)


@router.patch("/{app_id}/envs/{environment}", response_model=ApplicationResponse)
async def update_environment(
    app_id: str,
    environment: EnvironmentName,
    request: AppEnvironmentUpdate,
    session: SessionDep,
    user: DeveloperDep,
):
    """Altera só os campos enviados. Vale a partir do próximo deploy."""
    check_environment_permission(user, environment)
    with http_errors():
        return await app_service.update_environment(
            session,
            app_id,
            environment,
            request.model_dump(exclude_none=True),
            actor=user.email,
        )


@router.delete("/{app_id}/envs/{environment}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_environment(
    app_id: str,
    environment: EnvironmentName,
    session: SessionDep,
    user: DeveloperDep,
    force: bool = False,
) -> None:
    """Remove o ambiente, as variáveis e o container. `force` funciona como em `DELETE /apps`."""
    check_environment_permission(user, environment)
    with http_errors():
        await removal_service.delete_environment(
            session, app_id, environment, force=force, actor=user.email
        )


@router.get("/{app_id}/envs/{environment}/vars")
async def list_env_vars(
    app_id: str, environment: EnvironmentName, session: SessionDep, _user: CurrentUserDep
) -> list[EnvVarResponse]:
    """Variáveis do ambiente. O valor das secretas vem sempre mascarado."""
    with http_errors():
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
    check_environment_permission(user, environment)
    with http_errors():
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
    check_environment_permission(user, environment)
    with http_errors():
        await app_service.delete_env_var(session, app_id, environment, var_id, actor=user.email)
