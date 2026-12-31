from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.v1.deps import (
    CurrentUserDep,
    DeveloperDep,
    SessionDep,
    check_environment_permission,
)
from app.api.v1.errors import http_errors
from app.api.v1.schemas import (
    CiResponse,
    DeploymentLogsResponse,
    DeploymentResponse,
    DeployRequest,
)
from app.domain.enums import EnvironmentName
from app.infrastructure.db.session import get_session_factory
from app.services import app_service, ci_service, deploy_service

router = APIRouter(tags=["Deploys"])

SessionFactoryDep = Annotated[async_sessionmaker[AsyncSession], Depends(get_session_factory)]


@router.post("/apps/{app_id}/deploy", status_code=status.HTTP_202_ACCEPTED)
async def deploy(
    app_id: str,
    request: DeployRequest,
    session: SessionDep,
    session_factory: SessionFactoryDep,
    background: BackgroundTasks,
    user: DeveloperDep,
) -> DeploymentResponse:
    """Inicia o deploy do último commit da branch. Acompanhe em `/deployments/{id}/logs`.

    Em `prod`, responde 409 se o CI do commit não passou, a não ser que venha um
    `ciOverrideReason`, que fica na auditoria.
    """
    check_environment_permission(user, request.environment)
    with http_errors():
        deployment = await deploy_service.start_deploy(
            session,
            app_id,
            request.environment,
            server_id=request.server_id,
            ci_override_reason=request.ci_override_reason,
            actor=user.email,
        )
    background.add_task(deploy_service.execute, session_factory, deployment.id)
    return DeploymentResponse.model_validate(deployment)


@router.get("/apps/{app_id}/envs/{environment}/ci")
async def get_ci(
    app_id: str, environment: EnvironmentName, session: SessionDep, _user: CurrentUserDep
) -> CiResponse:
    """O commit que o próximo deploy publicaria e o resultado do CI dele no GitHub."""
    with http_errors():
        app, env = await app_service.get_app_with_environment(session, app_id, environment)
        commit, ci = await deploy_service.read_next_commit(session, app, env)
    return CiResponse(
        branch=env.branch,
        commit_sha=commit.sha,
        commit_message=commit.message,
        status=ci.status,
        failed_checks=ci.failed_checks,
        blocks_deploy=ci_service.blocks_deploy(environment, ci.status),
    )


@router.post("/deployments/{deployment_id}/rollback", status_code=status.HTTP_202_ACCEPTED)
async def rollback(
    deployment_id: str,
    session: SessionDep,
    session_factory: SessionFactoryDep,
    background: BackgroundTasks,
    user: DeveloperDep,
) -> DeploymentResponse:
    """Volta para a versão deste deploy, com as variáveis atuais do ambiente."""
    with http_errors():
        original = await deploy_service.get_deployment(session, deployment_id)
        check_environment_permission(user, original.environment)
        deployment = await deploy_service.start_rollback(session, original, actor=user.email)
    background.add_task(deploy_service.execute, session_factory, deployment.id, is_rollback=True)
    return DeploymentResponse.model_validate(deployment)


@router.get("/deployments", response_model=list[DeploymentResponse])
async def list_deployments(session: SessionDep, _user: CurrentUserDep, app_id: str | None = None):
    """Os 100 deploys mais recentes, de todas as aplicações ou de uma."""
    return await deploy_service.list_deployments(session, app_id)


@router.get("/deployments/{deployment_id}/logs")
async def get_deployment_logs(
    deployment_id: str, session: SessionDep, _user: CurrentUserDep, container: bool = False
) -> DeploymentLogsResponse:
    """O deploy e seus logs. Com `container=true`, inclui a saída atual do container."""
    with http_errors():
        deployment = await deploy_service.get_deployment(session, deployment_id)
        response = DeploymentLogsResponse.model_validate(deployment)
        if container:
            response.container_logs = await deploy_service.read_container_logs(session, deployment)
    return response
