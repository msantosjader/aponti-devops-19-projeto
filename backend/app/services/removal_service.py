"""Exclusão de ambientes e aplicações, junto com os containers deles nas VPS."""

from collections.abc import Collection

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.enums import DeployStatus, EnvironmentName
from app.infrastructure.db.models import (
    Application,
    AuditLog,
    Deployment,
    EnvVar,
    ServerPort,
    VpsServer,
)
from app.infrastructure.ssh import deployer
from app.infrastructure.ssh.client import SSHError
from app.services.app_service import ConflictError, get_app_with_environment
from app.services.deploy_service import project_name, run_on_server


async def delete_environment(
    session: AsyncSession, app_id: str, environment: EnvironmentName, *, force: bool, actor: str
) -> None:
    """Remove o ambiente, as variáveis e o container. O histórico de deploys fica."""
    app, env = await get_app_with_environment(session, app_id, environment)
    left_behind = await _remove_containers(session, app, [environment], force=force)
    for model in (EnvVar, ServerPort):
        await session.execute(
            delete(model).where(model.app_id == app_id, model.environment == environment)
        )
    app.environments.remove(env)
    session.add(
        AuditLog(
            actor=actor,
            action="app_env_delete",
            target=f"{app.name} ({environment})",
            details=_details(env.domain, left_behind),
        )
    )
    await session.commit()


async def delete_app(session: AsyncSession, app: Application, *, force: bool, actor: str) -> None:
    """Remove a aplicação inteira, inclusive o histórico de deploys. A auditoria fica."""
    environments = [env.environment for env in app.environments]
    left_behind = await _remove_containers(session, app, environments, force=force)
    await session.delete(app)
    session.add(
        AuditLog(
            actor=actor,
            action="app_delete",
            target=app.name,
            details=_details(app.repo_full_name, left_behind),
        )
    )
    await session.commit()


async def _remove_containers(
    session: AsyncSession,
    app: Application,
    environments: Collection[EnvironmentName],
    *,
    force: bool,
) -> list[str]:
    """Remove os containers em todas as VPS onde já houve deploy.

    Com `force`, segue mesmo sem conseguir e devolve as VPS em que algo pode ter sobrado.
    """
    await _check_not_deploying(session, app, environments)
    # Há uma porta reservada para cada VPS por onde o ambiente passou.
    deployed = await session.execute(
        select(ServerPort.environment, VpsServer)
        .join(VpsServer, VpsServer.id == ServerPort.server_id)
        .where(ServerPort.app_id == app.id, ServerPort.environment.in_(environments))
    )
    left_behind = []
    for environment, server in deployed.all():
        try:
            result = await run_on_server(
                session, server, deployer.remove_script(project_name(app, environment))
            )
            if not result.succeeded:
                raise SSHError("Não foi possível remover o container ou o domínio.")
        except SSHError as exc:
            if not force:
                raise SSHError(f"{server.name}: {exc} Nada foi excluído da plataforma.") from exc
            left_behind.append(server.name)
    # Um deploy pode ter começado durante o SSH.
    await _check_not_deploying(session, app, environments)
    return left_behind


async def _check_not_deploying(
    session: AsyncSession, app: Application, environments: Collection[EnvironmentName]
) -> None:
    running = await session.scalar(
        select(Deployment.id).where(
            Deployment.app_id == app.id,
            Deployment.environment.in_(environments),
            Deployment.status == DeployStatus.RUNNING,
        )
    )
    if running:
        raise ConflictError("Há um deploy em andamento. Espere ele terminar.")


def _details(description: str, left_behind: list[str]) -> str:
    if not left_behind:
        return description
    return f"{description}. Container pode ter sobrado em: {', '.join(left_behind)}"
