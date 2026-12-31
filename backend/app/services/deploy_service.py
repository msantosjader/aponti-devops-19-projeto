import traceback
from collections.abc import Iterable, Mapping, Sequence
from datetime import UTC, datetime

import structlog
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.domain.enums import CiStatus, DeployStatus, EnvironmentName, HealthStatus
from app.infrastructure.db.models import (
    DOMAIN_ERROR_LENGTH,
    AppEnvironment,
    Application,
    AuditLog,
    Deployment,
    EnvVar,
    GitHubIntegration,
    ServerPort,
    VpsServer,
)
from app.infrastructure.github.client import Commit, GitHubClient
from app.infrastructure.security.crypto import decrypt_secret
from app.infrastructure.ssh import deployer
from app.infrastructure.ssh.client import SSHError, SSHResult, run_script
from app.infrastructure.ssh.deployer import SwitchResult
from app.services.app_service import (
    ConflictError,
    InvalidAppError,
    NotFoundError,
    get_app_with_environment,
)
from app.services.ci_service import CiResult, blocks_deploy, read_last_commit
from app.services.github_service import IntegrationNotConfiguredError, get_integration
from app.services.server_service import build_target, remember_host_key

logger = structlog.get_logger()

DEPLOYMENTS_LIMIT = 100
MAX_LOG_LINES_PER_STEP = 200
# Esconder valores menores (ex.: "1") só embaralharia os logs.
MIN_MASKED_LENGTH = 4

# Como fica a versão que já estava no ar quando a nova falha.
HEALTH_AFTER_FAILURE = {
    SwitchResult.RESTORED: HealthStatus.HEALTHY,
    SwitchResult.RESTORED_UNHEALTHY: HealthStatus.UNHEALTHY,
    SwitchResult.REMOVED: HealthStatus.UNKNOWN,
    None: HealthStatus.UNKNOWN,
}


class _DeployFailedError(Exception):
    """Interrompe o deploy; a mensagem vai para os logs dele."""


# --- Consultas ---


async def list_deployments(session: AsyncSession, app_id: str | None) -> Sequence[Deployment]:
    query = select(Deployment).order_by(Deployment.started_at.desc()).limit(DEPLOYMENTS_LIMIT)
    if app_id is not None:
        query = query.where(Deployment.app_id == app_id)
    return (await session.scalars(query)).all()


async def get_deployment(session: AsyncSession, deployment_id: str) -> Deployment:
    deployment = await session.get(Deployment, deployment_id)
    if deployment is None:
        raise NotFoundError("Deploy não encontrado.")
    return deployment


async def read_container_logs(session: AsyncSession, deployment: Deployment) -> list[str]:
    """Últimas linhas do container que está no ar agora, no servidor deste deploy."""
    server = await _get_server(session, deployment.server_id)
    if server is None:
        raise NotFoundError("O servidor deste deploy foi removido.")
    _, secrets = await _load_variables(session, deployment)
    result = await run_on_server(
        session,
        server,
        deployer.container_logs_script(project_name(deployment.app, deployment.environment)),
    )
    if not result.succeeded:
        raise SSHError("Não foi possível ler os logs do container.")
    return _mask(result.output, secrets).splitlines()


# --- Início: responde ao usuário antes de o trabalho na VPS começar ---


async def start_deploy(
    session: AsyncSession,
    app_id: str,
    environment: EnvironmentName,
    *,
    server_id: str | None,
    ci_override_reason: str | None,
    actor: str,
) -> Deployment:
    """Registra o deploy do último commit da branch. `execute` faz o resto.

    Em produção, só segue se o CI passou ou se veio um motivo para liberar mesmo assim.
    """
    app, env = await get_app_with_environment(session, app_id, environment)
    server = await _get_server(session, server_id or env.server_id)
    if server is None:
        raise InvalidAppError("Servidor não encontrado.")
    commit, ci = await read_next_commit(session, app, env)
    blocked = blocks_deploy(environment, ci.status)
    if blocked and ci_override_reason is None:
        raise ConflictError(
            f"{ci.describe()} Em produção, o deploy só segue sem o CI se for informado um motivo."
        )

    deployment = Deployment(
        app=app,
        environment=environment,
        server_id=server.id,
        server_name=server.name,
        version_tag=await _next_version(session, app_id, environment),
        commit_sha=commit.sha,
        commit_message=commit.message,
        status=DeployStatus.RUNNING,
        ci_status=ci.status,
        triggered_by=actor,
    )
    if ci.status is not CiStatus.PASSED:
        _log(deployment, f"Atenção: {ci.describe()}")
    release_note = ""
    if blocked:
        release_note = f"Liberado sem o CI por {actor}. Motivo: {ci_override_reason}"
        _log(deployment, release_note)
    return await _register(session, deployment, action="deploy", note=release_note)


async def read_next_commit(
    session: AsyncSession, app: Application, env: AppEnvironment
) -> tuple[Commit, CiResult]:
    """O commit que um deploy publicaria agora e o resultado do CI dele."""
    integration = await _require_integration(session)
    await session.commit()  # não segura a conexão do banco enquanto fala com o GitHub
    async with GitHubClient(decrypt_secret(integration.token_encrypted)) as github:
        return await read_last_commit(github, app.repo_full_name, env.branch)


async def start_rollback(session: AsyncSession, original: Deployment, *, actor: str) -> Deployment:
    """Registra a volta para a versão de um deploy anterior, na VPS atual do ambiente."""
    if original.status is not DeployStatus.SUCCESS:
        raise ConflictError("Só é possível voltar para um deploy que terminou com sucesso.")
    _, env = await get_app_with_environment(session, original.app_id, original.environment)
    server = await _get_server(session, env.server_id)
    if server is None:
        raise InvalidAppError("Servidor não encontrado.")
    await _require_integration(session)
    deployment = Deployment(
        app=original.app,
        environment=original.environment,
        server_id=server.id,
        server_name=server.name,
        version_tag=original.version_tag,
        commit_sha=original.commit_sha,
        commit_message=original.commit_message,
        status=DeployStatus.RUNNING,
        triggered_by=actor,
    )
    return await _register(session, deployment, action="rollback")


async def fail_interrupted(session: AsyncSession) -> int:
    """Na partida da API: o que estava "running" morreu com o processo anterior."""
    query = select(Deployment).where(Deployment.status == DeployStatus.RUNNING)
    interrupted = (await session.scalars(query)).all()
    for deployment in interrupted:
        _log(
            deployment,
            "A API reiniciou durante o deploy. Confira a aplicação e faça o deploy de novo.",
        )
        _finish(deployment, DeployStatus.FAILED)
    await session.commit()
    return len(interrupted)


# --- Execução em segundo plano ---


async def execute(
    session_factory: async_sessionmaker[AsyncSession],
    deployment_id: str,
    *,
    is_rollback: bool = False,
) -> None:
    """Publica na VPS e grava o resultado. Nunca deixa o deploy em "running"."""
    try:
        async with session_factory() as session:
            await _execute(session, deployment_id, is_rollback=is_rollback)
    except Exception as exc:
        # Sem a mensagem nem as variáveis locais, que podem conter segredos.
        logger.error(
            "deploy_crashed",
            deployment_id=deployment_id,
            error=type(exc).__name__,
            where=traceback.format_tb(exc.__traceback__)[-3:],
        )
        async with session_factory() as session:
            deployment = await get_deployment(session, deployment_id)
            _log(deployment, "Erro interno da plataforma. Avise um admin.")
            _finish(deployment, DeployStatus.FAILED)
            await session.commit()


async def _execute(session: AsyncSession, deployment_id: str, *, is_rollback: bool) -> None:
    deployment = await get_deployment(session, deployment_id)
    _, env = await get_app_with_environment(session, deployment.app_id, deployment.environment)
    try:
        await _publish(session, deployment, env, is_rollback=is_rollback)
    except (SSHError, _DeployFailedError) as exc:
        _log(deployment, str(exc))
        _finish(deployment, DeployStatus.FAILED)
    else:
        _finish(deployment, DeployStatus.ROLLED_BACK if is_rollback else DeployStatus.SUCCESS)
    await session.commit()


async def _publish(
    session: AsyncSession, deployment: Deployment, env: AppEnvironment, *, is_rollback: bool
) -> None:
    server = await _get_server(session, deployment.server_id)
    if server is None:
        raise _DeployFailedError("O servidor foi removido.")
    integration = await _require_integration(session)
    token = decrypt_secret(integration.token_encrypted)
    variables, secrets = await _load_variables(session, deployment)
    secrets = [*secrets, token]
    image = f"{deployment.app.ghcr_image}:{deployment.commit_sha}"

    _log(deployment, f"Baixando {image} em {server.name}.")
    pulled = await run_on_server(
        session,
        server,
        deployer.pull_script(
            image=image,
            username=integration.organization,
            token=token,
            reuse_local=is_rollback,
        ),
    )
    _log(deployment, *_mask(pulled.output, secrets).splitlines())
    if not pulled.succeeded:
        raise _DeployFailedError(
            "Não foi possível obter a imagem. Confira se o pipeline do repositório já publicou"
            " este commit no GHCR. A versão no ar não foi alterada."
        )

    release = deployer.Release(
        project=project_name(deployment.app, deployment.environment),
        image=image,
        host_port=await _reserve_port(session, deployment, server),
        container_port=env.port,
        domain=env.domain,
        health_path=env.health_path,
        variables=variables,
    )
    _log(deployment, f"Subindo {deployment.version_tag} na porta interna {release.host_port}.")
    await _switch(session, deployment, env, server, release, secrets)
    await _publish_domain(session, deployment, env, server, release)


async def _switch(
    session: AsyncSession,
    deployment: Deployment,
    env: AppEnvironment,
    server: VpsServer,
    release: deployer.Release,
    secrets: list[str],
) -> None:
    same_server = env.server_id == server.id
    try:
        switched = await run_on_server(session, server, deployer.switch_script(release))
    except SSHError:
        # A conexão caiu no meio da troca: não dá para saber qual versão ficou no ar.
        if same_server:
            env.health_status = HealthStatus.UNKNOWN
        raise
    lines, result = deployer.parse_switch(switched.output)
    _log(deployment, *_mask("\n".join(lines), secrets).splitlines())

    if result is not SwitchResult.HEALTHY:
        deployment.health_status = HealthStatus.UNHEALTHY
        if same_server:
            env.health_status = HEALTH_AFTER_FAILURE[result]
        raise _DeployFailedError("A nova versão não ficou saudável.")

    if not same_server and env.current_version is not None:
        previous = await _get_server(session, env.server_id)
        _log(
            deployment,
            f"A versão anterior continua no ar em {previous.name if previous else 'outra VPS'}."
            " Aponte o domínio para o novo servidor e depois remova o container antigo.",
        )
    deployment.health_status = HealthStatus.HEALTHY
    env.server_id = server.id
    env.health_status = HealthStatus.HEALTHY
    env.current_version = f"{deployment.version_tag} ({deployment.commit_sha[:7]})"
    env.last_deploy_at = datetime.now(UTC)


async def _publish_domain(
    session: AsyncSession,
    deployment: Deployment,
    env: AppEnvironment,
    server: VpsServer,
    release: deployer.Release,
) -> None:
    """Publica o domínio com HTTPS. A versão já está no ar: se falhar, o deploy não falha."""
    _log(deployment, f"Publicando https://{release.domain}.")
    try:
        published = await run_on_server(session, server, deployer.publish_site_script(release))
    except SSHError as exc:
        error = str(exc)
    else:
        _log(deployment, *published.output.splitlines())
        error = None if published.succeeded else deployer.parse_site_error(published.output)

    if error is None:
        env.published_domain = release.domain
        env.domain_error = None
        return
    env.domain_error = error[:DOMAIN_ERROR_LENGTH]
    _log(
        deployment,
        f"A aplicação está no ar, mas o domínio não foi publicado: {error}"
        " Corrija e faça o deploy de novo.",
    )


async def run_on_server(session: AsyncSession, server: VpsServer, script: str) -> SSHResult:
    target = build_target(server)
    # Publica os logs até aqui e devolve a conexão do banco durante o SSH.
    await session.commit()
    result = await run_script(
        target, script, command_timeout=deployer.SCRIPT_TIMEOUT_SECONDS, check=False
    )
    remember_host_key(server, result)
    return result


async def _reserve_port(session: AsyncSession, deployment: Deployment, server: VpsServer) -> int:
    """Porta do ambiente nesta VPS: escolhida no primeiro deploy e mantida nos seguintes."""
    reserved = await session.scalar(
        select(ServerPort.port).where(
            ServerPort.server_id == server.id,
            ServerPort.app_id == deployment.app_id,
            ServerPort.environment == deployment.environment,
        )
    )
    if reserved is not None:
        return reserved

    listening = await run_on_server(session, server, deployer.LISTENING_SCRIPT)
    in_use = deployer.parse_listening(listening.output)
    while True:
        taken = await session.scalars(
            select(ServerPort.port).where(ServerPort.server_id == server.id)
        )
        try:
            port = deployer.choose_port(in_use | set(taken))
        except deployer.NoFreePortError:
            raise _DeployFailedError("Não há porta livre neste servidor.") from None
        try:
            async with session.begin_nested():
                session.add(
                    ServerPort(
                        server_id=server.id,
                        app_id=deployment.app_id,
                        environment=deployment.environment,
                        port=port,
                    )
                )
        except IntegrityError:
            # Outro deploy simultâneo ficou com ela; tenta a próxima.
            in_use.add(port)
            continue
        await session.commit()
        return port


# --- Auxiliares ---


async def _register(
    session: AsyncSession, deployment: Deployment, *, action: str, note: str = ""
) -> Deployment:
    app_name, environment = deployment.app.name, deployment.environment
    session.add(deployment)
    session.add(
        AuditLog(
            actor=deployment.triggered_by,
            action=action,
            target=f"{app_name} ({environment})",
            details=f"{deployment.version_tag} ({deployment.commit_sha[:7]})"
            f" em {deployment.server_name}{note and f'. {note}'}",
        )
    )
    try:
        await session.commit()
    except IntegrityError:
        # O índice único do banco só permite um deploy "running" por ambiente.
        await session.rollback()
        raise ConflictError(
            f"Já existe um deploy em andamento em {app_name} ({environment})."
        ) from None
    return deployment


async def _next_version(session: AsyncSession, app_id: str, environment: EnvironmentName) -> str:
    tags = await session.scalars(
        select(Deployment.version_tag).where(
            Deployment.app_id == app_id, Deployment.environment == environment
        )
    )
    return f"v{max((int(tag.removeprefix('v')) for tag in tags), default=0) + 1}"


async def _get_server(session: AsyncSession, server_id: str | None) -> VpsServer | None:
    return await session.get(VpsServer, server_id) if server_id else None


async def _require_integration(session: AsyncSession) -> GitHubIntegration:
    integration = await get_integration(session)
    if integration is None:
        raise IntegrationNotConfiguredError
    return integration


async def _load_variables(
    session: AsyncSession, deployment: Deployment
) -> tuple[Mapping[str, str], list[str]]:
    """Variáveis do ambiente, decifradas, e a lista dos valores que são secretos."""
    env_vars = await session.scalars(
        select(EnvVar)
        .where(EnvVar.app_id == deployment.app_id, EnvVar.environment == deployment.environment)
        .order_by(EnvVar.key)
    )
    variables, secrets = {}, []
    for env_var in env_vars:
        value = decrypt_secret(env_var.value) if env_var.is_secret else env_var.value
        variables[env_var.key] = value
        if env_var.is_secret:
            secrets.append(value)
    return variables, secrets


def _mask(text: str, secrets: Iterable[str]) -> str:
    """Troca segredos por ***, inclusive cada linha dos que têm várias (ex.: chaves)."""
    values = {line for secret in secrets for line in [secret, *secret.splitlines()]}
    # Os maiores primeiro: um segredo pode conter outro.
    for value in sorted(values, key=len, reverse=True):
        if len(value) >= MIN_MASKED_LENGTH:
            text = text.replace(value, "***")
    return text


def project_name(app: Application, environment: EnvironmentName) -> str:
    """Nome do projeto do Compose e da pasta do ambiente na VPS."""
    return f"{app.name}-{environment}"


def _log(deployment: Deployment, *lines: str) -> None:
    # Uma lista nova, para o SQLAlchemy perceber a mudança.
    deployment.logs = [*(deployment.logs or []), *lines[-MAX_LOG_LINES_PER_STEP:]]


def _finish(deployment: Deployment, status: DeployStatus) -> None:
    deployment.status = status
    elapsed = datetime.now(UTC) - deployment.started_at
    deployment.duration_seconds = round(elapsed.total_seconds())
