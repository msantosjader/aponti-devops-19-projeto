from collections.abc import Mapping, Sequence
from dataclasses import asdict
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.enums import DeployStatus, ServerProvider, ServerStatus
from app.infrastructure.db.models import (
    AppEnvironment,
    Application,
    AuditLog,
    Deployment,
    VpsServer,
)
from app.infrastructure.security.crypto import decrypt_secret, encrypt_secret
from app.infrastructure.ssh.client import (
    SSHError,
    SSHResult,
    SSHTarget,
    check_private_key,
    host_key_fingerprint,
    run_script,
)
from app.infrastructure.ssh.telemetry import COLLECT_SCRIPT, parse_telemetry

CONNECTION_FIELDS = {"host", "ssh_port", "ssh_user", "ssh_private_key"}


class ServerNotFoundError(Exception):
    pass


class ServerNameTakenError(Exception):
    pass


class ServerInUseError(Exception):
    """A mensagem diz o que impede a exclusão e pode ser mostrada."""


async def list_servers(session: AsyncSession) -> Sequence[VpsServer]:
    return (await session.scalars(select(VpsServer).order_by(VpsServer.name))).all()


async def get_server(session: AsyncSession, server_id: str) -> VpsServer:
    server = await session.get(VpsServer, server_id)
    if server is None:
        raise ServerNotFoundError
    return server


async def create_server(
    session: AsyncSession,
    *,
    name: str,
    host: str,
    ssh_port: int,
    ssh_user: str,
    provider: ServerProvider,
    ssh_private_key: str,
    actor: str,
) -> VpsServer:
    check_private_key(ssh_private_key)
    server = VpsServer(
        name=name,
        host=host,
        ssh_port=ssh_port,
        ssh_user=ssh_user,
        provider=provider,
        ssh_private_key_encrypted=encrypt_secret(ssh_private_key),
    )
    session.add(server)
    session.add(
        AuditLog(
            actor=actor,
            action="server_create",
            target=name,
            details=f"{ssh_user}@{host}:{ssh_port}",
        )
    )
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise ServerNameTakenError from exc
    return server


async def update_server(
    session: AsyncSession, server_id: str, changes: Mapping[str, Any], *, actor: str
) -> VpsServer:
    """Altera os campos enviados.

    A identidade gravada continua valendo: se o novo endereço for de outra máquina, a
    conexão é recusada até um admin redefinir a chave de host.
    """
    server = await get_server(session, server_id)
    fields = dict(changes)
    if private_key := fields.pop("ssh_private_key", None):
        check_private_key(private_key)
        server.ssh_private_key_encrypted = encrypt_secret(private_key)
    for field, value in fields.items():
        setattr(server, field, value)
    if CONNECTION_FIELDS & changes.keys():
        server.status = ServerStatus.OFFLINE
        server.last_error = "Os dados de conexão mudaram. Teste a conexão."
    session.add(
        AuditLog(
            actor=actor,
            action="server_update",
            target=server.name,
            details=", ".join(sorted(changes)),
        )
    )
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise ServerNameTakenError from exc
    return server


async def delete_server(session: AsyncSession, server_id: str, *, actor: str) -> None:
    server = await get_server(session, server_id)
    used_by = await session.execute(
        select(Application.name, AppEnvironment.environment)
        .join(AppEnvironment, AppEnvironment.app_id == Application.id)
        .where(AppEnvironment.server_id == server_id)
        .order_by(Application.name)
    )
    if names := [f"{name} ({environment})" for name, environment in used_by]:
        raise ServerInUseError(f"O servidor é usado por: {', '.join(names)}.")
    if await session.scalar(
        select(Deployment.id).where(
            Deployment.server_id == server_id, Deployment.status == DeployStatus.RUNNING
        )
    ):
        raise ServerInUseError("Há um deploy em andamento neste servidor.")
    await session.delete(server)
    session.add(
        AuditLog(
            actor=actor, action="server_delete", target=server.name, details=f"Host {server.host}"
        )
    )
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise ServerInUseError("O servidor acabou de ser usado por uma aplicação.") from exc


def build_target(server: VpsServer) -> SSHTarget:
    return SSHTarget(
        host=server.host,
        port=server.ssh_port,
        user=server.ssh_user,
        private_key=decrypt_secret(server.ssh_private_key_encrypted),
        host_key=server.host_key,
    )


def remember_host_key(server: VpsServer, result: SSHResult) -> None:
    """Grava a identidade apresentada; `run_script` já recusou se ela tiver mudado."""
    server.host_key = result.host_key
    server.host_key_fingerprint = host_key_fingerprint(result.host_key)


async def check_server(session: AsyncSession, server_id: str, *, actor: str) -> VpsServer:
    """Conecta na VPS e atualiza status e telemetria. Falha de conexão não é erro da API."""
    server = await get_server(session, server_id)
    target = build_target(server)
    # Devolve a conexão do banco: o SSH pode levar dezenas de segundos.
    await session.commit()

    try:
        result = await run_script(target, COLLECT_SCRIPT)
    except SSHError as exc:
        server.status = ServerStatus.OFFLINE
        server.last_error = str(exc)
    else:
        server.status = ServerStatus.ONLINE
        server.last_error = None
        remember_host_key(server, result)
        for field, value in asdict(parse_telemetry(result.output)).items():
            setattr(server, field, value)
    server.last_checked_at = datetime.now(UTC)
    session.add(
        AuditLog(
            actor=actor,
            action="server_test",
            target=server.name,
            details=server.last_error or "Conexão SSH OK",
        )
    )
    await session.commit()
    return server


async def reset_host_key(session: AsyncSession, server_id: str, *, actor: str) -> None:
    """Esquece a identidade da VPS (ex.: reinstalada); a próxima conexão grava a nova."""
    server = await get_server(session, server_id)
    details = f"Identidade anterior: {server.host_key_fingerprint or 'nenhuma'}"
    server.host_key = None
    server.host_key_fingerprint = None
    session.add(
        AuditLog(actor=actor, action="server_host_key_reset", target=server.name, details=details)
    )
    await session.commit()
