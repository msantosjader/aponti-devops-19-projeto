import asyncio

import asyncssh
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog, VpsServer
from app.infrastructure.security.crypto import decrypt_secret
from app.infrastructure.ssh import client as ssh_client
from tests.integration.fake_vps import CLIENT_KEY, PRIVATE_KEY, REPORT, FakeVps


@pytest.fixture
async def vps():
    fake = FakeVps()
    await fake.start()
    yield fake
    await fake.stop()


@pytest.fixture(autouse=True)
def encryption_key(monkeypatch):
    monkeypatch.setattr(settings, "encryption_key", SecretStr(Fernet.generate_key().decode()))


@pytest.fixture
async def admin(add_user):
    return await add_user(email="admin@example.com", role=UserRole.ADMIN)


@pytest.fixture
def headers(admin, auth_headers):
    return auth_headers(admin)


def server_body(**changes) -> dict:
    return {
        "name": "vps-01",
        "host": "127.0.0.1",
        "sshPort": 22,
        "sshUser": "deploy",
        "provider": "vps_propria",
        "sshPrivateKey": PRIVATE_KEY,
    } | changes


@pytest.fixture
def register(client, headers):
    async def _register(**changes) -> dict:
        response = await client.post("/servers", headers=headers, json=server_body(**changes))
        assert response.status_code == 201, response.text
        return response.json()

    return _register


@pytest.fixture
def run_test(client, headers):
    async def _run_test(server: dict) -> dict:
        response = await client.post(f"/servers/{server['id']}/test", headers=headers)
        assert response.status_code == 200, response.text
        return response.json()

    return _run_test


# --- Cadastro ---


async def test_admin_registers_server(register, admin, session):
    body = await register(name=" vps-01 ")

    assert (body["name"], body["host"], body["sshPort"], body["sshUser"]) == (
        "vps-01",
        "127.0.0.1",
        22,
        "deploy",
    )
    assert (body["status"], body["lastCheckedAt"], body["dockerVersion"]) == ("offline", None, None)
    assert not any("rivate" in field for field in body)

    stored = (await session.scalars(select(VpsServer))).one()
    assert "PRIVATE KEY" not in stored.ssh_private_key_encrypted
    assert decrypt_secret(stored.ssh_private_key_encrypted) == PRIVATE_KEY
    log = (await session.scalars(select(AuditLog))).one()
    assert (log.action, log.actor, log.target) == ("server_create", admin.email, "vps-01")


async def test_accepts_snake_case_sent_by_the_frontend(client, headers):
    body = {
        "name": "vps-01",
        "host": "vps.example.com",
        "ssh_port": 2222,
        "ssh_user": "deploy",
        "provider": "aws",
        "ssh_private_key": PRIVATE_KEY,
    }

    response = await client.post("/servers", headers=headers, json=body)

    assert (response.status_code, response.json()["sshPort"]) == (201, 2222)


async def test_duplicated_name_is_a_conflict(client, headers, register):
    await register()

    response = await client.post("/servers", headers=headers, json=server_body())

    assert response.status_code == 409


@pytest.mark.parametrize(
    "key",
    [
        "não é uma chave",
        CLIENT_KEY.export_public_key().decode(),
        CLIENT_KEY.export_private_key("pkcs8-pem", passphrase="senha").decode(),
    ],
    ids=["texto", "publica", "com-senha"],
)
async def test_unusable_private_key_is_rejected(client, headers, key):
    response = await client.post("/servers", headers=headers, json=server_body(sshPrivateKey=key))

    assert response.status_code == 400
    assert key.splitlines()[0] not in response.text


@pytest.mark.parametrize(
    "change",
    [
        {"host": "-oProxyCommand=x"},
        {"host": "a b"},
        {"host": ""},
        {"sshPort": 0},
        {"sshPort": 65536},
        {"sshUser": "deploy; rm"},
        {"name": " "},
        {"provider": "azure"},
    ],
)
async def test_invalid_server_data_is_rejected(client, headers, change):
    response = await client.post("/servers", headers=headers, json=server_body(**change))

    assert response.status_code == 422
    assert "PRIVATE KEY" not in response.text


async def test_permissions_by_role(client, add_user, auth_headers, register):
    server = await register()
    statuses = {}
    for role in (UserRole.DEVELOPER, UserRole.VIEWER):
        headers = auth_headers(await add_user(email=f"{role}@example.com", role=role))
        url = f"/servers/{server['id']}"
        statuses[role] = [
            (await client.get("/servers", headers=headers)).status_code,
            (await client.post("/servers", headers=headers, json=server_body())).status_code,
            (await client.post(f"{url}/test", headers=headers)).status_code,
            (await client.delete(f"{url}/host-key", headers=headers)).status_code,
        ]

    assert statuses == {
        UserRole.DEVELOPER: [200, 403, 200, 403],
        UserRole.VIEWER: [200, 403, 403, 403],
    }


# --- Teste de conexão ---


async def test_reachable_server_goes_online_with_telemetry(vps, register, run_test, session, admin):
    body = await run_test(await register(sshPort=vps.port))

    assert (body["status"], body["lastError"]) == ("online", None)
    assert (body["os"], body["dockerVersion"]) == ("Ubuntu 24.04.1 LTS", "27.3.1")
    assert (body["ramUsedGb"], body["ramTotalGb"], body["rebootRequired"]) == (2.0, 8.0, False)
    assert body["lastCheckedAt"]
    assert body["hostKeyFingerprint"].startswith("SHA256:")
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "server_test"))
    assert (log.actor, log.target) == (admin.email, "vps-01")


async def test_collection_script_works_on_a_real_linux(vps, register, run_test):
    vps.answer = vps.run_script

    body = await run_test(await register(sshPort=vps.port))

    assert body["status"] == "online"
    assert body["os"]
    assert 0 <= body["cpuUsagePercent"] <= 100
    assert 0 < body["ramUsedGb"] < body["ramTotalGb"]
    assert 0 < body["diskUsedGb"] <= body["diskTotalGb"]
    assert body["uptime"].startswith("up")
    assert body["lastBootAt"]


async def test_unreachable_server_goes_offline_and_keeps_last_telemetry(vps, register, run_test):
    server = await register(sshPort=vps.port)
    await run_test(server)
    await vps.stop()

    body = await run_test(server)

    assert body["status"] == "offline"
    assert body["lastError"]
    assert body["ramTotalGb"] == 8.0


async def test_server_that_refuses_the_key_goes_offline(register, run_test):
    vps = FakeVps()
    await vps.start(authorized=asyncssh.generate_private_key("ssh-ed25519"))

    body = await run_test(await register(sshPort=vps.port))
    await vps.stop()

    assert body["status"] == "offline"
    assert "chave" in body["lastError"]
    assert body["hostKeyFingerprint"] is None


async def test_server_that_hangs_goes_offline(vps, register, run_test, monkeypatch):
    async def hang(_script):
        await asyncio.sleep(30)

    vps.answer = hang
    monkeypatch.setattr(ssh_client, "COMMAND_TIMEOUT_SECONDS", 0.2)

    body = await run_test(await register(sshPort=vps.port))

    assert body["status"] == "offline"
    assert "tempo" in body["lastError"].lower()


async def test_unknown_server_returns_404(client, headers):
    assert (await client.post("/servers/nao-existe/test", headers=headers)).status_code == 404
    assert (await client.delete("/servers/nao-existe/host-key", headers=headers)).status_code == 404


# --- Identidade do servidor ---


@pytest.mark.parametrize("new_key_type", ["ssh-ed25519", "ecdsa-sha2-nistp256"])
async def test_server_with_a_different_identity_is_refused(vps, register, run_test, new_key_type):
    received = []

    async def spy(script):
        received.append(script)
        return REPORT

    server = await register(sshPort=vps.port)
    trusted = await run_test(server)
    port = vps.port
    await vps.stop()
    vps.answer = spy
    await vps.start(host_key=asyncssh.generate_private_key(new_key_type), port=port)

    body = await run_test(server)

    assert body["status"] == "offline"
    assert "identidade" in body["lastError"]
    assert body["hostKeyFingerprint"] == trusted["hostKeyFingerprint"]
    assert received == []


async def test_admin_can_trust_a_reinstalled_server(
    client, headers, vps, register, run_test, session
):
    server = await register(sshPort=vps.port)
    old = await run_test(server)
    port = vps.port
    await vps.stop()
    await vps.start(port=port)

    reset = await client.delete(f"/servers/{server['id']}/host-key", headers=headers)
    body = await run_test(server)

    assert reset.status_code == 204
    assert body["status"] == "online"
    assert body["hostKeyFingerprint"] != old["hostKeyFingerprint"]
    actions = await session.scalars(select(AuditLog.action))
    assert "server_host_key_reset" in actions.all()


# --- Edição e exclusão ---


async def test_edits_only_the_fields_sent(register, client, headers, session):
    server = await register()

    response = await client.patch(
        f"/servers/{server['id']}", headers=headers, json={"name": "vps-02", "sshPort": 2222}
    )

    body = response.json()
    assert response.status_code == 200
    assert (body["name"], body["sshPort"], body["sshUser"]) == ("vps-02", 2222, "deploy")
    stored = (await session.scalars(select(VpsServer))).one()
    assert decrypt_secret(stored.ssh_private_key_encrypted) == PRIVATE_KEY
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "server_update"))
    assert log.details == "name, ssh_port"


async def test_changed_address_keeps_the_known_identity(vps, register, run_test, client, headers):
    """Quem trocar o endereço por engano não envia nada a um servidor desconhecido."""
    server = await run_test(await register(sshPort=vps.port))

    response = await client.patch(
        f"/servers/{server['id']}", headers=headers, json={"host": "localhost"}
    )

    body = response.json()
    assert body["hostKeyFingerprint"] == server["hostKeyFingerprint"]
    assert body["status"] == "offline"
    assert "Teste" in body["lastError"]


async def test_replaces_the_private_key(vps, register, run_test, client, headers):
    server = await register(sshPort=vps.port)
    other = asyncssh.generate_private_key("ssh-ed25519").export_private_key().decode()

    response = await client.patch(
        f"/servers/{server['id']}", headers=headers, json={"sshPrivateKey": other}
    )

    assert "PRIVATE" not in response.text
    assert (await run_test(server))["status"] == "offline"


async def test_invalid_server_edits(register, client, headers):
    await register()
    server = await register(name="vps-02")
    url = f"/servers/{server['id']}"

    async def status(url=url, **body):
        return (await client.patch(url, headers=headers, json=body)).status_code

    assert await status(name="vps-01") == 409
    assert await status(sshPrivateKey="não é uma chave") == 400
    assert await status(host="a b") == 422
    assert await status(url="/servers/x", name="y") == 404


async def test_deletes_unused_server(register, client, headers, session):
    server = await register()

    responses = [await client.delete(f"/servers/{server['id']}", headers=headers) for _ in range(2)]

    assert [response.status_code for response in responses] == [204, 404]
    assert await session.scalar(select(AuditLog).where(AuditLog.action == "server_delete"))


async def test_only_admin_edits_and_deletes(register, client, add_user, auth_headers):
    server = await register()
    developer = auth_headers(await add_user())

    edited = await client.patch(f"/servers/{server['id']}", headers=developer, json={"name": "x"})
    deleted = await client.delete(f"/servers/{server['id']}", headers=developer)

    assert (edited.status_code, deleted.status_code) == (403, 403)
