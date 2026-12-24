import asyncio
import stat
from pathlib import Path

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import select

from app import main
from app.core.config import settings
from app.domain.enums import DeployStatus, IntegrationStatus, UserRole
from app.infrastructure.db.models import (
    Application,
    AuditLog,
    Deployment,
    EnvVar,
    GitHubIntegration,
    ServerPort,
    VpsServer,
)
from app.infrastructure.github import client as github_client
from app.infrastructure.security.crypto import encrypt_secret
from app.infrastructure.ssh import deployer
from app.services import deploy_service
from tests.integration.fake_vps import PRIVATE_KEY, FakeDockerHost

TOKEN = "ghp_" + "t" * 36
SHA_1, SHA_2 = "1" * 40, "2" * 40
# Valores que quebrariam um .env ou seriam interpretados pelo shell ou pelo Compose.
TRICKY = "a$HOME ${X:-y} \"aspas\" 'simples' `id` #fim\nlinha 2 = \\n"


def check(name="testes", status="completed", conclusion="success") -> dict:
    return {"name": name, "status": status, "conclusion": conclusion}


class FakeRepository:
    """Último commit da branch no GitHub simulado, com o resultado do CI dele."""

    def __init__(self):
        self.sha = SHA_1
        self.failure: httpx.Response | None = None
        self.checks: list[dict] = [check()]
        self.statuses: list[dict] = []
        self.ci_failure: httpx.Response | None = None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        commit_path = f"/repos/Terabits/portal/commits/{self.sha}"
        if request.url.path == f"{commit_path}/check-runs":
            return self.ci_failure or self._page_of_checks(request)
        if request.url.path == f"{commit_path}/status":
            return httpx.Response(200, json={"statuses": self.statuses})
        assert request.url.path == "/repos/Terabits/portal/commits/develop"
        return self.failure or httpx.Response(
            200, json={"sha": self.sha, "commit": {"message": "feat: novidade\n\ndetalhes"}}
        )

    def _page_of_checks(self, request: httpx.Request) -> httpx.Response:
        """Uma verificação por página, para exercitar a paginação."""
        page = int(request.url.params.get("page", "1"))
        headers = {}
        if page < len(self.checks):
            next_url = request.url.copy_set_param("page", page + 1)
            headers["Link"] = f'<{next_url}>; rel="next"'
        body = {"total_count": len(self.checks), "check_runs": self.checks[page - 1 : page]}
        return httpx.Response(200, headers=headers, json=body)


@pytest.fixture
def repository(monkeypatch):
    fake = FakeRepository()
    monkeypatch.setattr(github_client, "build_transport", lambda: httpx.MockTransport(fake))
    return fake


@pytest.fixture(autouse=True)
def fast_and_isolated(monkeypatch):
    monkeypatch.setattr(settings, "encryption_key", SecretStr(Fernet.generate_key().decode()))
    monkeypatch.setattr(deployer, "HEALTH_ATTEMPTS", 2)
    monkeypatch.setattr(deployer, "HEALTH_INTERVAL_SECONDS", 0)
    monkeypatch.setattr(deployer, "SITE_COMMAND", '"$HOME/bin/aponti-site"', raising=False)


@pytest.fixture
async def headers(add_user, auth_headers):
    return {
        role.value: auth_headers(await add_user(email=f"{role}@example.com", role=role))
        for role in UserRole
    }


@pytest.fixture
async def add_vps(session, tmp_path):
    started = []

    async def _add_vps(name="vps-01") -> tuple[FakeDockerHost, str]:
        host = FakeDockerHost(tmp_path / name)
        await host.start()
        started.append(host)
        server = VpsServer(
            name=name,
            host="127.0.0.1",
            ssh_port=host.port,
            ssh_user="deploy",
            ssh_private_key_encrypted=encrypt_secret(PRIVATE_KEY),
        )
        session.add(server)
        await session.commit()
        return host, server.id

    yield _add_vps
    for host in started:
        await host.stop()


@pytest.fixture
async def vps(add_vps, session):
    session.add(
        GitHubIntegration(
            id="github",
            organization="Terabits",
            token_encrypted=encrypt_secret(TOKEN),
            token_masked="ghp_",
            status=IntegrationStatus.CONNECTED,
            updated_by="admin@example.com",
        )
    )
    host, server_id = await add_vps()
    host.server_id = server_id
    return host


@pytest.fixture
def create_app(client, headers, vps):
    async def _create_app(name="portal", environment="staging") -> str:
        response = await client.post(
            "/apps",
            headers=headers["admin"],
            json={
                "name": name,
                "stack": "FastAPI",
                "repoFullName": "Terabits/portal",
                "branch": "develop",
                "environment": environment,
                "serverId": vps.server_id,
                "domain": f"{name}-{environment}.example.com",
                "port": 3000,
                "healthPath": "/health",
            },
        )
        assert response.status_code == 201, response.text
        return response.json()["id"]

    return _create_app


@pytest.fixture
async def app_id(create_app, repository):
    return await create_app()


@pytest.fixture
def deploy(client, headers):
    """Dispara o deploy e devolve o resultado final (nos testes ele já terminou)."""

    async def _deploy(app_id, environment="staging", role="admin", **extra) -> dict:
        response = await client.post(
            f"/apps/{app_id}/deploy",
            headers=headers[role],
            json={"environment": environment} | extra,
        )
        assert response.status_code == 202, response.text
        assert response.json()["status"] == "running"
        return await read(client, headers, response.json()["id"])

    return _deploy


async def read(client, headers, deployment_id: str) -> dict:
    response = await client.get(f"/deployments/{deployment_id}/logs", headers=headers["viewer"])
    assert response.status_code == 200
    return response.json()


@pytest.fixture
def environment(client, headers):
    async def _environment(app_id) -> dict:
        response = await client.get(f"/apps/{app_id}", headers=headers["viewer"])
        return response.json()["environments"][0]

    return _environment


# --- Deploy ---


async def test_successful_deploy(app_id, deploy, environment, vps, session):
    result = await deploy(app_id)

    assert (result["status"], result["healthStatus"]) == ("success", "healthy")
    assert (result["versionTag"], result["commitSha"]) == ("v1", "1111111")
    assert result["commitMessage"] == "feat: novidade"
    assert (result["appName"], result["serverName"]) == ("portal", "vps-01")
    assert result["triggeredBy"] == "admin@example.com"
    service = vps.running("portal-staging")
    assert service["image"] == f"ghcr.io/terabits/portal:{SHA_1}"
    assert service["ports"] == ["127.0.0.1:20000:3000"]
    env = await environment(app_id)
    assert (env["currentVersion"], env["healthStatus"]) == ("v1 (1111111)", "healthy")
    assert env["lastDeployAt"]
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "deploy"))
    assert (log.actor, log.target) == ("admin@example.com", "portal (staging)")


async def test_first_connection_records_the_server_identity(app_id, deploy, vps, session):
    await deploy(app_id)

    server = await session.get(VpsServer, vps.server_id, populate_existing=True)
    assert server.host_key_fingerprint.startswith("SHA256:")


async def test_variables_reach_the_container_intact_and_stay_out_of_the_logs(
    app_id, deploy, client, headers, vps
):
    url = f"/apps/{app_id}/envs/staging/vars"
    await client.post(url, headers=headers["admin"], json={"key": "SENHA", "value": TRICKY})
    await client.post(
        url, headers=headers["admin"], json={"key": "MODO", "value": "teste", "isSecret": False}
    )

    result = await deploy(app_id)

    # O Compose troca $$ por $; qualquer outro caractere chega como está.
    received = {
        key: value.replace("$$", "$")
        for key, value in vps.running("portal-staging")["environment"].items()
    }
    assert received == {"SENHA": TRICKY, "MODO": "teste"}
    assert "aspas" not in str(result["logs"])
    compose_file = vps.home / ".aponti/portal-staging/compose.yaml"
    assert stat.S_IMODE(compose_file.stat().st_mode) == 0o600


async def test_github_token_is_used_without_leaving_traces(app_id, deploy, vps):
    result = await deploy(app_id)

    assert vps.read("login-password") == TOKEN
    assert not Path(vps.read("login-config").strip()).exists()
    assert TOKEN not in vps.read("docker-calls")  # argumentos aparecem no `ps` da VPS
    assert TOKEN not in str(result["logs"])


async def test_health_check_looks_like_a_real_request(app_id, deploy, vps):
    await deploy(app_id)

    call = vps.read("curl-calls")
    assert "http://127.0.0.1:20000/health" in call
    assert "Host: portal-staging.example.com" in call


async def test_unhealthy_version_is_replaced_by_the_previous_one(
    app_id, deploy, environment, vps, repository
):
    await deploy(app_id)
    repository.sha = SHA_2
    vps.write("unhealthy", SHA_2 + "\n")
    vps.write("container-output", "ERRO: faltou configurar X\n")

    result = await deploy(app_id)

    assert (result["status"], result["healthStatus"]) == ("failed", "unhealthy")
    assert any("faltou configurar X" in line for line in result["logs"])
    assert vps.running("portal-staging")["image"].endswith(SHA_1)
    env = await environment(app_id)
    assert (env["currentVersion"], env["healthStatus"]) == ("v1 (1111111)", "healthy")


async def test_unhealthy_first_version_is_removed(app_id, deploy, environment, vps):
    vps.write("unhealthy", SHA_1 + "\n")

    result = await deploy(app_id)

    assert result["status"] == "failed"
    assert vps.running("portal-staging") is None
    env = await environment(app_id)
    assert (env["currentVersion"], env["healthStatus"]) == (None, "unknown")


async def test_missing_image_does_not_touch_the_running_version(
    app_id, deploy, environment, vps, repository
):
    await deploy(app_id)
    repository.sha = SHA_2
    vps.write("registry-down")
    vps.write("docker-calls")

    result = await deploy(app_id)

    assert (result["status"], result["healthStatus"]) == ("failed", "unknown")
    assert any("manifest unknown" in line for line in result["logs"])
    assert " up " not in vps.read("docker-calls")
    assert (await environment(app_id))["healthStatus"] == "healthy"


async def test_unreachable_server_fails_with_the_reason(app_id, deploy, vps):
    await vps.stop()

    result = await deploy(app_id)

    assert result["status"] == "failed"
    assert any("conectar" in line for line in result["logs"])


async def test_unexpected_error_does_not_leave_the_deploy_running(app_id, deploy, monkeypatch):
    def explode(*_args, **_kwargs):
        raise RuntimeError("detalhe interno")

    monkeypatch.setattr(deployer, "switch_script", explode)

    result = await deploy(app_id)

    assert result["status"] == "failed"
    assert "detalhe interno" not in str(result["logs"])


async def test_logs_are_visible_while_it_runs_and_a_second_deploy_waits(
    app_id, create_app, deploy, client, headers, vps
):
    other_app = await create_app(name="outra")
    vps.write("hold")
    first = asyncio.create_task(deploy(app_id))
    try:
        async with asyncio.timeout(10):
            while "pull --quiet" not in vps.read("docker-calls"):
                await asyncio.sleep(0.02)
        listed = await client.get(f"/deployments?app_id={app_id}", headers=headers["viewer"])
        second = await client.post(
            f"/apps/{app_id}/deploy", headers=headers["admin"], json={"environment": "staging"}
        )
    finally:
        (vps.home / "hold").unlink()

    (running,) = listed.json()
    assert running["status"] == "running"
    assert running["logs"]
    assert second.status_code == 409
    assert (await first)["status"] == "success"
    assert (await deploy(other_app))["status"] == "success"


@pytest.mark.parametrize(
    ("role", "environment", "expected"),
    [("developer", "staging", 202), ("developer", "prod", 403), ("viewer", "dev", 403)],
)
async def test_who_can_deploy(client, headers, create_app, repository, role, environment, expected):
    app_id = await create_app(environment=environment)

    response = await client.post(
        f"/apps/{app_id}/deploy", headers=headers[role], json={"environment": environment}
    )

    assert response.status_code == expected


async def test_invalid_requests_do_not_create_deployments(
    app_id, client, headers, repository, session
):
    async def status(app=app_id, **body):
        response = await client.post(f"/apps/{app}/deploy", headers=headers["admin"], json=body)
        return response.status_code

    assert await status(app="x", environment="staging") == 404
    assert await status(environment="dev") == 404
    assert await status(environment="staging", server_id="x") == 422
    repository.failure = httpx.Response(422)  # o GitHub responde assim a uma branch inexistente
    assert await status(environment="staging") == 422
    repository.failure = httpx.Response(503)
    assert await status(environment="staging") == 502
    assert (await session.scalars(select(Deployment))).all() == []


# --- Portas e troca de VPS ---


async def test_each_app_gets_its_own_port_and_keeps_it(create_app, deploy, vps, repository):
    vps.write("listening", "LISTEN 0 4096 127.0.0.1:20000 0.0.0.0:*\nLISTEN 0 128 [::]:20002 *:*\n")
    first, second = await create_app("um"), await create_app("dois")

    await deploy(first)
    await deploy(second)
    await deploy(first)

    assert vps.running("um-staging")["ports"] == ["127.0.0.1:20001:3000"]
    assert vps.running("dois-staging")["ports"] == ["127.0.0.1:20003:3000"]


async def test_simultaneous_first_deploys_get_different_ports(create_app, deploy, vps, repository):
    apps = [await create_app(name) for name in ("um", "dois", "tres")]

    results = await asyncio.gather(*(deploy(app) for app in apps))

    assert [result["status"] for result in results] == ["success"] * 3
    ports = {vps.running(f"{name}-staging")["ports"][0] for name in ("um", "dois", "tres")}
    assert len(ports) == 3


async def test_deploy_to_another_server(app_id, deploy, environment, add_vps, vps):
    await deploy(app_id)
    other, other_id = await add_vps("vps-02")

    result = await deploy(app_id, server_id=other_id)

    assert (result["status"], result["serverName"]) == ("success", "vps-02")
    assert other.running("portal-staging")
    assert vps.running("portal-staging")  # o domínio ainda aponta para ela
    assert any("vps-01" in line for line in result["logs"])
    assert (await environment(app_id))["serverId"] == other_id


async def test_failed_move_keeps_the_original_server(app_id, deploy, environment, add_vps, vps):
    await deploy(app_id)
    other, other_id = await add_vps("vps-02")
    other.write("unhealthy", SHA_1 + "\n")

    await deploy(app_id, server_id=other_id)

    env = await environment(app_id)
    assert (env["serverId"], env["healthStatus"]) == (vps.server_id, "healthy")


# --- Rollback ---


async def test_rollback_restores_a_previous_version(
    app_id, deploy, environment, client, headers, vps, repository, session
):
    first = await deploy(app_id)
    repository.sha = SHA_2
    await deploy(app_id)
    vps.write("registry-down")  # a imagem já está na VPS

    response = await client.post(
        f"/deployments/{first['id']}/rollback", headers=headers["developer"]
    )
    result = await read(client, headers, response.json()["id"])

    assert response.status_code == 202
    assert result["id"] != first["id"]
    assert (result["status"], result["versionTag"]) == ("rolled_back", "v1")
    assert vps.running("portal-staging")["image"].endswith(SHA_1)
    assert (await environment(app_id))["currentVersion"] == "v1 (1111111)"
    assert await session.scalar(select(AuditLog).where(AuditLog.action == "rollback"))


async def test_next_deploy_after_rollback_gets_a_new_version(app_id, deploy, client, headers):
    first = await deploy(app_id)
    await client.post(f"/deployments/{first['id']}/rollback", headers=headers["admin"])

    assert (await deploy(app_id))["versionTag"] == "v2"


async def test_only_successful_deploys_can_be_restored(app_id, deploy, client, headers, vps):
    vps.write("unhealthy", SHA_1 + "\n")
    failed = await deploy(app_id)

    response = await client.post(f"/deployments/{failed['id']}/rollback", headers=headers["admin"])

    assert response.status_code == 409


async def test_developer_cannot_roll_back_prod(create_app, deploy, client, headers, repository):
    app_id = await create_app(environment="prod")
    first = await deploy(app_id, environment="prod")

    response = await client.post(
        f"/deployments/{first['id']}/rollback", headers=headers["developer"]
    )

    assert response.status_code == 403


async def test_unknown_deployment_returns_404(client, headers):
    rollback = await client.post("/deployments/x/rollback", headers=headers["admin"])
    logs = await client.get("/deployments/x/logs", headers=headers["admin"])

    assert (rollback.status_code, logs.status_code) == (404, 404)


# --- Logs, reinício da API e auditoria ---


async def test_container_logs_hide_secrets(app_id, deploy, client, headers, vps):
    url = f"/apps/{app_id}/envs/staging/vars"
    await client.post(url, headers=headers["admin"], json={"key": "K", "value": "super-segredo"})
    result = await deploy(app_id)
    vps.write("container-output", "pronto\nchave=super-segredo\n")

    response = await client.get(
        f"/deployments/{result['id']}/logs?container=true", headers=headers["viewer"]
    )

    assert response.json()["containerLogs"] == ["pronto", "chave=***"]
    assert result["containerLogs"] is None


async def test_container_logs_of_unreachable_server(app_id, deploy, client, headers, vps):
    result = await deploy(app_id)
    await vps.stop()

    response = await client.get(
        f"/deployments/{result['id']}/logs?container=true", headers=headers["viewer"]
    )

    assert response.status_code == 502


async def test_restart_closes_interrupted_deploys(
    app_id, deploy, client, headers, session, session_factory, monkeypatch
):
    async def crash(*_args, **_kwargs):
        """A API cai antes de o deploy começar."""

    with monkeypatch.context() as patch:
        patch.setattr(deploy_service, "execute", crash)
        interrupted = await deploy(app_id)
    assert interrupted["status"] == "running"

    monkeypatch.setattr(main, "SessionLocal", session_factory)
    monkeypatch.setattr(settings, "admin_email", "")
    async with main.app.router.lifespan_context(main.app):
        pass

    closed = await read(client, headers, interrupted["id"])
    assert closed["status"] == DeployStatus.FAILED
    assert "reiniciou" in closed["logs"][-1]
    assert (await deploy(app_id))["status"] == "success"


async def test_audit_log_lists_newest_first(app_id, deploy, client, headers):
    await deploy(app_id)

    everything = await client.get("/audit-logs", headers=headers["viewer"])
    newest = await client.get("/audit-logs?limit=1", headers=headers["viewer"])

    assert [log["action"] for log in everything.json()] == ["deploy", "app_create"]
    assert newest.json() == everything.json()[:1]
    assert set(newest.json()[0]) == {"id", "timestamp", "actor", "action", "target", "details"}
    assert (await client.get("/audit-logs")).status_code == 401


# --- Edição e exclusão ---


async def test_restored_version_is_checked_with_its_own_health_path(
    app_id, deploy, environment, client, headers, vps, repository
):
    await deploy(app_id)
    edited = await client.patch(
        f"/apps/{app_id}/envs/staging", headers=headers["admin"], json={"healthPath": "/novo"}
    )
    assert edited.status_code == 200
    repository.sha = SHA_2
    vps.write("unhealthy", SHA_2 + "\n")
    vps.write("curl-calls")

    await deploy(app_id)

    calls = vps.read("curl-calls").splitlines()
    assert calls[0].endswith("/novo")
    assert calls[-1].endswith("/health")
    assert (await environment(app_id))["healthStatus"] == "healthy"


async def test_deleting_environment_removes_the_container(
    app_id, deploy, client, headers, vps, session
):
    url = f"/apps/{app_id}/envs/staging"
    await client.post(f"{url}/vars", headers=headers["admin"], json={"key": "K", "value": "v"})
    await deploy(app_id)

    response = await client.delete(url, headers=headers["developer"])

    assert response.status_code == 204
    assert vps.running("portal-staging") is None
    assert not (vps.home / ".aponti/portal-staging").exists()
    assert (await client.get(f"/apps/{app_id}", headers=headers["admin"])).json()[
        "environments"
    ] == []
    assert (await session.scalars(select(EnvVar))).all() == []
    assert (await session.scalars(select(ServerPort))).all() == []
    assert len((await session.scalars(select(Deployment))).all()) == 1  # o histórico fica
    assert await session.scalar(select(AuditLog).where(AuditLog.action == "app_env_delete"))


async def test_deleting_app_cleans_every_server_it_used(
    app_id, deploy, client, headers, add_vps, vps, session
):
    await deploy(app_id)
    other, other_id = await add_vps("vps-02")
    await deploy(app_id, server_id=other_id)

    response = await client.delete(f"/apps/{app_id}", headers=headers["admin"])

    assert response.status_code == 204
    assert (vps.running("portal-staging"), other.running("portal-staging")) == (None, None)
    assert (await session.scalars(select(Application))).all() == []
    assert await session.scalar(select(AuditLog).where(AuditLog.action == "app_delete"))


async def test_unreachable_server_blocks_deletion_unless_forced(
    app_id, deploy, client, headers, vps, session
):
    await deploy(app_id)
    await vps.stop()

    refused = await client.delete(f"/apps/{app_id}", headers=headers["admin"])
    assert refused.status_code == 502
    assert (await client.get(f"/apps/{app_id}", headers=headers["admin"])).status_code == 200

    forced = await client.delete(f"/apps/{app_id}?force=true", headers=headers["admin"])
    assert forced.status_code == 204
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "app_delete"))
    assert "vps-01" in log.details


async def test_never_deployed_app_is_deleted_without_connecting(app_id, client, headers, vps):
    await vps.stop()

    response = await client.delete(f"/apps/{app_id}", headers=headers["admin"])

    assert response.status_code == 204


async def test_developer_cannot_delete_prod(create_app, client, headers):
    app_id = await create_app(environment="prod")

    env = await client.delete(f"/apps/{app_id}/envs/prod", headers=headers["developer"])
    app = await client.delete(f"/apps/{app_id}", headers=headers["developer"])

    assert (env.status_code, app.status_code) == (403, 403)


async def test_nothing_is_deleted_during_a_deploy(app_id, deploy, client, headers, monkeypatch):
    async def still_running(*_args, **_kwargs):
        pass

    monkeypatch.setattr(deploy_service, "execute", still_running)
    await deploy(app_id)

    env = await client.delete(f"/apps/{app_id}/envs/staging", headers=headers["admin"])
    app = await client.delete(f"/apps/{app_id}?force=true", headers=headers["admin"])

    assert (env.status_code, app.status_code) == (409, 409)


# --- Domínio e HTTPS ---

DOMAIN = "portal-staging.example.com"


async def test_deploy_publishes_the_domain(app_id, deploy, environment, vps):
    result = await deploy(app_id)

    assert vps.read("site-portal-staging").split() == [DOMAIN, "20000"]
    assert any(f"https://{DOMAIN}" in line for line in result["logs"])
    env = await environment(app_id)
    assert (env["publishedDomain"], env["domainError"]) == (DOMAIN, None)


async def test_domain_failure_keeps_the_deploy_and_tells_the_reason(
    app_id, deploy, environment, vps
):
    vps.write("site-error", "saída do certbot\nERRO: O domínio ainda não existe no DNS.\n")

    result = await deploy(app_id)

    assert (result["status"], result["healthStatus"]) == ("success", "healthy")
    assert any("saída do certbot" in line for line in result["logs"])
    env = await environment(app_id)
    assert env["currentVersion"] == "v1 (1111111)"
    assert env["publishedDomain"] is None
    assert env["domainError"] == "O domínio ainda não existe no DNS."

    (vps.home / "site-error").unlink()
    await deploy(app_id)
    env = await environment(app_id)
    assert (env["publishedDomain"], env["domainError"]) == (DOMAIN, None)


async def test_server_without_the_site_command_asks_for_a_new_bootstrap(
    app_id, deploy, environment, vps
):
    (vps.home / "bin/aponti-site").unlink()

    result = await deploy(app_id)

    assert result["status"] == "success"
    assert "bootstrap" in (await environment(app_id))["domainError"]


async def test_connection_lost_while_publishing_the_domain_is_not_a_failed_deploy(
    app_id, deploy, environment, monkeypatch
):
    real = deploy_service.run_script

    async def drop(target, script, **options):
        if "publish" in script:
            raise deploy_service.SSHError("Não foi possível conectar ao servidor.")
        return await real(target, script, **options)

    monkeypatch.setattr(deploy_service, "run_script", drop)

    assert (await deploy(app_id))["status"] == "success"
    assert "conectar" in (await environment(app_id))["domainError"]


async def test_edited_domain_goes_live_on_the_next_deploy(
    app_id, deploy, environment, client, headers, vps
):
    await deploy(app_id)
    await client.patch(
        f"/apps/{app_id}/envs/staging",
        headers=headers["admin"],
        json={"domain": "novo.example.com"},
    )
    env = await environment(app_id)
    assert (env["domain"], env["publishedDomain"]) == ("novo.example.com", DOMAIN)

    await deploy(app_id)

    assert vps.read("site-portal-staging").split() == ["novo.example.com", "20000"]
    assert (await environment(app_id))["publishedDomain"] == "novo.example.com"


async def test_unhealthy_version_does_not_touch_the_domain(app_id, deploy, vps):
    vps.write("unhealthy", SHA_1 + "\n")

    await deploy(app_id)

    assert vps.read("site-calls") == ""


async def test_deleting_environment_removes_the_domain(app_id, deploy, client, headers, vps):
    await deploy(app_id)
    url = f"/apps/{app_id}/envs/staging"
    vps.write("site-error", "ERRO: Nginx com erro.\n")
    refused = await client.delete(url, headers=headers["admin"])
    assert refused.status_code == 502
    (vps.home / "site-error").unlink()

    response = await client.delete(url, headers=headers["admin"])

    assert response.status_code == 204
    assert not (vps.home / "site-portal-staging").exists()


async def test_server_without_the_site_command_can_still_be_cleaned(
    app_id, deploy, client, headers, vps
):
    await deploy(app_id)
    (vps.home / "bin/aponti-site").unlink()

    response = await client.delete(f"/apps/{app_id}/envs/staging", headers=headers["admin"])

    assert response.status_code == 204


# --- CI antes do deploy ---

RUNNING_CHECK = check("build", status="in_progress", conclusion=None)
CI_CASES = [
    ([check(), check("lint", conclusion="skipped")], [], "passed"),
    ([check(), check("lint", conclusion="failure"), RUNNING_CHECK], [], "failed"),
    ([check(conclusion="cancelled")], [], "failed"),
    ([check(), RUNNING_CHECK], [], "running"),
    ([], [], "missing"),
    ([check(conclusion="skipped")], [], "missing"),
    # Serviços antigos de CI usam os "statuses" do commit.
    ([], [{"context": "jenkins", "state": "success"}], "passed"),
    ([check()], [{"context": "jenkins", "state": "error"}], "failed"),
    ([check()], [{"context": "jenkins", "state": "pending"}], "running"),
]


@pytest.mark.parametrize(("checks", "statuses", "expected"), CI_CASES)
async def test_ci_result_of_the_next_commit(
    create_app, client, headers, repository, checks, statuses, expected
):
    app_id = await create_app(environment="prod")
    repository.checks, repository.statuses = checks, statuses

    response = await client.get(f"/apps/{app_id}/envs/prod/ci", headers=headers["viewer"])

    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["commitSha"]) == (expected, SHA_1[:7])
    assert (body["branch"], body["commitMessage"]) == ("develop", "feat: novidade")
    assert body["blocksDeploy"] is (expected != "passed")


async def test_ci_result_names_what_failed_and_only_blocks_prod(
    app_id, client, headers, repository
):
    repository.checks = [check(), check("lint", conclusion="failure")]
    repository.statuses = [{"context": "jenkins", "state": "failure"}]

    body = (await client.get(f"/apps/{app_id}/envs/staging/ci", headers=headers["viewer"])).json()

    assert body["failedChecks"] == ["lint", "jenkins"]
    assert body["blocksDeploy"] is False


async def test_ci_that_cannot_be_read_is_unknown(create_app, client, headers, repository):
    app_id = await create_app(environment="prod")
    repository.ci_failure = httpx.Response(403)

    body = (await client.get(f"/apps/{app_id}/envs/prod/ci", headers=headers["viewer"])).json()

    assert (body["status"], body["blocksDeploy"]) == ("unknown", True)


@pytest.mark.parametrize(
    ("checks", "ci_failure", "expected"),
    [
        ([check(conclusion="failure")], None, "failed"),
        ([RUNNING_CHECK], None, "running"),
        ([], None, "missing"),
        ([], httpx.Response(403), "unknown"),
    ],
)
async def test_staging_deploys_with_a_warning(
    app_id, deploy, repository, checks, ci_failure, expected
):
    repository.checks, repository.ci_failure = checks, ci_failure

    result = await deploy(app_id)

    assert (result["status"], result["ciStatus"]) == ("success", expected)
    assert result["logs"][0].startswith("Atenção:")


async def test_prod_deploys_when_the_ci_passed(create_app, deploy, repository):
    app_id = await create_app(environment="prod")

    result = await deploy(app_id, environment="prod")

    assert (result["status"], result["ciStatus"]) == ("success", "passed")
    assert not any("Atenção" in line for line in result["logs"])


@pytest.mark.parametrize(
    ("checks", "ci_failure", "reason"),
    [
        ([check("lint", conclusion="failure")], None, "lint"),
        ([RUNNING_CHECK], None, "andamento"),
        ([], None, "não tem"),
        ([], httpx.Response(403), "consultar"),
    ],
)
async def test_prod_is_blocked_without_a_passing_ci(
    create_app, client, headers, repository, session, vps, checks, ci_failure, reason
):
    app_id = await create_app(environment="prod")
    repository.checks, repository.ci_failure = checks, ci_failure

    response = await client.post(
        f"/apps/{app_id}/deploy", headers=headers["admin"], json={"environment": "prod"}
    )

    assert response.status_code == 409
    assert reason in response.json()["detail"]
    assert (await session.scalars(select(Deployment))).all() == []
    assert vps.read("docker-calls") == ""


async def test_admin_can_release_prod_with_an_audited_reason(
    create_app, deploy, repository, session
):
    app_id = await create_app(environment="prod")
    repository.checks = [check(conclusion="failure")]

    result = await deploy(app_id, environment="prod", ciOverrideReason="  Correção urgente  ")

    assert (result["status"], result["ciStatus"]) == ("success", "failed")
    assert any("Correção urgente" in line for line in result["logs"])
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "deploy"))
    assert "Correção urgente" in log.details


async def test_reason_is_not_recorded_when_it_was_not_needed(
    create_app, deploy, repository, session
):
    app_id = await create_app(environment="prod")

    await deploy(app_id, environment="prod", ciOverrideReason="Correção urgente")

    log = await session.scalar(select(AuditLog).where(AuditLog.action == "deploy"))
    assert "Correção urgente" not in log.details


@pytest.mark.parametrize("reason", ["", "    ", "abc", "x" * 301, "duas\nlinhas"])
async def test_release_reason_must_be_meaningful(create_app, client, headers, repository, reason):
    app_id = await create_app(environment="prod")

    response = await client.post(
        f"/apps/{app_id}/deploy",
        headers=headers["admin"],
        json={"environment": "prod", "ciOverrideReason": reason},
    )

    assert response.status_code == 422


async def test_rollback_does_not_depend_on_the_ci(create_app, deploy, client, headers, repository):
    app_id = await create_app(environment="prod")
    first = await deploy(app_id, environment="prod")
    repository.checks = [check(conclusion="failure")]

    response = await client.post(f"/deployments/{first['id']}/rollback", headers=headers["admin"])

    assert response.status_code == 202
    result = await read(client, headers, response.json()["id"])
    assert (result["status"], result["ciStatus"]) == ("rolled_back", None)
