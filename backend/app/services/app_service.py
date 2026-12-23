from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.enums import EnvironmentName
from app.infrastructure.db.models import AppEnvironment, Application, AuditLog, EnvVar, VpsServer
from app.infrastructure.security.crypto import encrypt_secret
from app.services.github_service import IntegrationNotConfiguredError, get_integration


class NotFoundError(Exception):
    """App, ambiente ou variável inexistente; a mensagem pode ser mostrada."""


class ConflictError(Exception):
    """Nome, domínio ou ambiente repetido; a mensagem pode ser mostrada."""


class InvalidAppError(Exception):
    """Servidor ou repositório que não pode ser usado; a mensagem pode ser mostrada."""


@dataclass(frozen=True)
class EnvironmentConfig:
    environment: EnvironmentName
    server_id: str
    branch: str
    domain: str
    port: int
    health_path: str


async def list_apps(session: AsyncSession) -> Sequence[Application]:
    return (await session.scalars(select(Application).order_by(Application.name))).all()


async def get_app(session: AsyncSession, app_id: str) -> Application:
    app = await session.get(Application, app_id)
    if app is None:
        raise NotFoundError("Aplicação não encontrada.")
    return app


async def create_app(
    session: AsyncSession,
    *,
    name: str,
    stack: str,
    repo_full_name: str,
    config: EnvironmentConfig,
    actor: str,
) -> Application:
    await _check_repository_owner(session, repo_full_name)
    if await session.scalar(select(Application.id).where(Application.name == name)):
        raise ConflictError("Já existe uma aplicação com este nome.")
    app = Application(
        name=name,
        stack=stack,
        repo_full_name=repo_full_name,
        ghcr_image=f"ghcr.io/{repo_full_name.lower()}",
        environments=[await _build_environment(session, config)],
    )
    session.add(app)
    session.add(
        AuditLog(
            actor=actor,
            action="app_create",
            target=name,
            details=f"{repo_full_name}, ambiente {config.environment}",
        )
    )
    await _commit(session)
    return app


async def add_environment(
    session: AsyncSession, app_id: str, config: EnvironmentConfig, *, actor: str
) -> Application:
    app = await get_app(session, app_id)
    if any(env.environment == config.environment for env in app.environments):
        raise ConflictError(f"A aplicação já tem o ambiente {config.environment}.")
    app.environments.append(await _build_environment(session, config))
    session.add(
        AuditLog(
            actor=actor,
            action="app_env_create",
            target=f"{app.name} ({config.environment})",
            details=config.domain,
        )
    )
    await _commit(session)
    return app


async def update_app(session: AsyncSession, app_id: str, *, stack: str, actor: str) -> Application:
    app = await get_app(session, app_id)
    app.stack = stack
    session.add(
        AuditLog(actor=actor, action="app_update", target=app.name, details=f"stack={stack}")
    )
    await _commit(session)
    return app


async def update_environment(
    session: AsyncSession,
    app_id: str,
    environment: EnvironmentName,
    changes: Mapping[str, str | int],
    *,
    actor: str,
) -> Application:
    """Altera branch, domínio, porta ou health check. Vale a partir do próximo deploy."""
    app, env = await get_app_with_environment(session, app_id, environment)
    if "domain" in changes and changes["domain"] != env.domain:
        await _check_domain_is_free(session, str(changes["domain"]))
    for field, value in changes.items():
        setattr(env, field, value)
    session.add(
        AuditLog(
            actor=actor,
            action="app_env_update",
            target=f"{app.name} ({environment})",
            details=", ".join(f"{field}={value}" for field, value in changes.items()),
        )
    )
    await _commit(session)
    return app


async def list_env_vars(
    session: AsyncSession, app_id: str, environment: EnvironmentName
) -> Sequence[EnvVar]:
    await get_app_with_environment(session, app_id, environment)
    query = select(EnvVar).where(EnvVar.app_id == app_id, EnvVar.environment == environment)
    return (await session.scalars(query.order_by(EnvVar.key))).all()


async def save_env_var(
    session: AsyncSession,
    app_id: str,
    environment: EnvironmentName,
    *,
    key: str,
    value: str,
    is_secret: bool,
    actor: str,
) -> EnvVar:
    """Cria a variável ou substitui o valor da que já tem essa chave."""
    app, _ = await get_app_with_environment(session, app_id, environment)
    env_var = await session.scalar(
        select(EnvVar).where(
            EnvVar.app_id == app_id, EnvVar.environment == environment, EnvVar.key == key
        )
    )
    action = "atualizada" if env_var else "criada"
    if env_var is None:
        env_var = EnvVar(app_id=app_id, environment=environment, key=key)
        session.add(env_var)
    env_var.value = encrypt_secret(value) if is_secret else value
    env_var.is_secret = is_secret
    kind = "secreta" if is_secret else "pública"
    _audit_env_update(session, app, environment, actor, f"Variável {key} {action} ({kind})")
    await _commit(session)
    return env_var


async def delete_env_var(
    session: AsyncSession, app_id: str, environment: EnvironmentName, var_id: str, *, actor: str
) -> None:
    app, _ = await get_app_with_environment(session, app_id, environment)
    env_var = await session.get(EnvVar, var_id)
    # Sem conferir o ambiente, quem só edita staging apagaria uma variável de produção.
    if env_var is None or (env_var.app_id, env_var.environment) != (app_id, environment):
        raise NotFoundError("Variável não encontrada.")
    await session.delete(env_var)
    _audit_env_update(session, app, environment, actor, f"Variável {env_var.key} removida")
    await _commit(session)


async def get_app_with_environment(
    session: AsyncSession, app_id: str, environment: EnvironmentName
) -> tuple[Application, AppEnvironment]:
    app = await get_app(session, app_id)
    for env in app.environments:
        if env.environment == environment:
            return app, env
    raise NotFoundError(f"A aplicação não tem o ambiente {environment}.")


async def _check_repository_owner(session: AsyncSession, repo_full_name: str) -> None:
    """Sem isto, qualquer imagem pública do GHCR poderia ser executada nas VPS."""
    integration = await get_integration(session)
    if integration is None:
        raise IntegrationNotConfiguredError
    owner = repo_full_name.partition("/")[0]
    if owner.lower() != integration.organization.lower():
        raise InvalidAppError(f"O repositório precisa ser de {integration.organization}.")


async def _check_domain_is_free(session: AsyncSession, domain: str) -> None:
    if await session.scalar(select(AppEnvironment.id).where(AppEnvironment.domain == domain)):
        raise ConflictError("Este domínio já é usado por outro ambiente.")


async def _build_environment(session: AsyncSession, config: EnvironmentConfig) -> AppEnvironment:
    if await session.get(VpsServer, config.server_id) is None:
        raise InvalidAppError("Servidor não encontrado.")
    await _check_domain_is_free(session, config.domain)
    return AppEnvironment(
        environment=config.environment,
        server_id=config.server_id,
        branch=config.branch,
        domain=config.domain,
        port=config.port,
        health_path=config.health_path,
    )


def _audit_env_update(
    session: AsyncSession, app: Application, environment: EnvironmentName, actor: str, details: str
) -> None:
    session.add(
        AuditLog(
            actor=actor,
            action="env_update",
            target=f"{app.name} ({environment})",
            details=details,
        )
    )


async def _commit(session: AsyncSession) -> None:
    try:
        await session.commit()
    except IntegrityError as exc:
        # As checagens acima dão a mensagem exata; aqui só chega quem perdeu uma corrida.
        await session.rollback()
        raise ConflictError("Outra pessoa acabou de salvar os mesmos dados. Recarregue.") from exc
