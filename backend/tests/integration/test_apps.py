import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.domain.enums import IntegrationStatus, UserRole
from app.infrastructure.db.models import AuditLog, EnvVar, GitHubIntegration, VpsServer
from app.infrastructure.security.crypto import decrypt_secret

MASK = "••••••••"


@pytest.fixture(autouse=True)
def encryption_key(monkeypatch):
    monkeypatch.setattr(settings, "encryption_key", SecretStr(Fernet.generate_key().decode()))


@pytest.fixture
async def headers(add_user, auth_headers):
    """Cabeçalhos por perfil: headers["admin"], headers["developer"], headers["viewer"]."""
    return {
        role.value: auth_headers(await add_user(email=f"{role}@example.com", role=role))
        for role in UserRole
    }


@pytest.fixture
async def integration(session):
    session.add(
        GitHubIntegration(
            id="github",
            organization="Terabits",
            token_encrypted="cifrado",
            token_masked="ghp_",
            status=IntegrationStatus.CONNECTED,
            updated_by="admin@example.com",
        )
    )
    await session.commit()


@pytest.fixture
async def server(session, integration):
    vps = VpsServer(
        name="vps-01", host="192.0.2.10", ssh_user="deploy", ssh_private_key_encrypted="cifrado"
    )
    session.add(vps)
    await session.commit()
    return vps


@pytest.fixture
def app_body(server):
    def _app_body(**changes) -> dict:
        return {
            "name": "portal-api",
            "stack": "FastAPI",
            "repoFullName": "Terabits/Portal-API",
            "branch": "develop",
            "environment": "staging",
            "serverId": server.id,
            "domain": "Staging.Example.com",
            "port": 3000,
            "healthPath": "/health",
        } | changes

    return _app_body


@pytest.fixture
def create_app(client, headers, app_body):
    async def _create_app(**changes) -> dict:
        response = await client.post("/apps", headers=headers["admin"], json=app_body(**changes))
        assert response.status_code == 201, response.text
        return response.json()

    return _create_app


# --- Aplicações ---


async def test_creates_app_with_first_environment(create_app, client, headers, server, session):
    body = await create_app()

    app_id = body["id"]
    assert body == {
        "id": app_id,
        "name": "portal-api",
        "stack": "FastAPI",
        "repoFullName": "Terabits/Portal-API",
        "ghcrImage": "ghcr.io/terabits/portal-api",
        "environments": [
            {
                "environment": "staging",
                "serverId": server.id,
                "branch": "develop",
                "domain": "staging.example.com",
                "port": 3000,
                "healthPath": "/health",
                "healthStatus": "unknown",
                "currentVersion": None,
                "lastDeployAt": None,
                "publishedDomain": None,
                "domainError": None,
            }
        ],
    }
    assert (await client.get(f"/apps/{app_id}", headers=headers["viewer"])).json() == body
    assert (await client.get("/apps", headers=headers["viewer"])).json() == [body]
    log = (await session.scalars(select(AuditLog))).one()
    assert (log.action, log.actor, log.target) == ("app_create", "admin@example.com", "portal-api")


@pytest.mark.parametrize(
    ("role", "environment", "expected"),
    [
        ("admin", "prod", 201),
        ("developer", "staging", 201),
        ("developer", "prod", 403),
        ("viewer", "dev", 403),
    ],
)
async def test_who_can_create_apps(client, headers, app_body, role, environment, expected):
    body = app_body(environment=environment)

    assert (await client.post("/apps", headers=headers[role], json=body)).status_code == expected


@pytest.mark.parametrize(
    "change",
    [
        {"name": "Portal API"},
        {"name": "-portal"},
        {"name": "x" * 51},
        {"stack": " "},
        {"repoFullName": "portal"},
        {"repoFullName": "Terabits/portal/../outro"},
        {"repoFullName": "Terabits/.."},
        {"branch": "main; rm -rf /"},
        {"branch": "a..b"},
        {"branch": "-x"},
        {"domain": "sem-ponto"},
        {"domain": "example.com; proxy_pass x"},
        {"port": 0},
        {"port": 70000},
        {"healthPath": "health"},
        {"healthPath": "/health$(id)"},
        {"environment": "homolog"},
    ],
)
async def test_invalid_app_data_is_rejected(client, headers, app_body, change):
    response = await client.post("/apps", headers=headers["admin"], json=app_body(**change))

    assert response.status_code == 422


async def test_unknown_server_is_rejected(client, headers, app_body):
    body = app_body(serverId="nao-existe")

    assert (await client.post("/apps", headers=headers["admin"], json=body)).status_code == 422


async def test_repository_must_belong_to_the_configured_organization(client, headers, app_body):
    """Senão, qualquer imagem pública do GHCR poderia ser executada nas VPS."""
    body = app_body(repoFullName="outra-org/portal")

    assert (await client.post("/apps", headers=headers["admin"], json=body)).status_code == 422


async def test_app_requires_github_integration(client, headers, app_body, session, integration):
    await session.delete(await session.get(GitHubIntegration, "github"))
    await session.commit()

    response = await client.post("/apps", headers=headers["admin"], json=app_body())

    assert response.status_code == 409


@pytest.mark.parametrize(
    ("change", "field"),
    [({"domain": "outro.example.com"}, "nome"), ({"name": "outra-api"}, "domínio")],
)
async def test_name_and_domain_are_unique(client, headers, app_body, create_app, change, field):
    await create_app()

    response = await client.post("/apps", headers=headers["admin"], json=app_body(**change))

    assert response.status_code == 409
    assert field in response.json()["detail"]


async def test_unknown_app_returns_404(client, headers):
    responses = [
        await client.get("/apps/x", headers=headers["admin"]),
        await client.get("/apps/x/envs/dev/vars", headers=headers["admin"]),
        await client.delete("/apps/x/envs/dev/vars/y", headers=headers["admin"]),
    ]

    assert [response.status_code for response in responses] == [404] * 3


# --- Ambientes ---


@pytest.fixture
def env_body(server):
    return {
        "environment": "prod",
        "serverId": server.id,
        "branch": "main",
        "domain": "api.example.com",
        "port": 3000,
        "healthPath": "/",
    }


async def test_adds_environment_to_existing_app(client, headers, create_app, env_body):
    app = await create_app()

    response = await client.post(f"/apps/{app['id']}/envs", headers=headers["admin"], json=env_body)

    assert response.status_code == 201
    assert {env["environment"] for env in response.json()["environments"]} == {"staging", "prod"}
    shown = await client.get(f"/apps/{app['id']}", headers=headers["admin"])
    assert len(shown.json()["environments"]) == 2


async def test_developer_cannot_add_prod(client, headers, create_app, env_body):
    app = await create_app()

    response = await client.post(
        f"/apps/{app['id']}/envs", headers=headers["developer"], json=env_body
    )

    assert response.status_code == 403


@pytest.mark.parametrize("change", [{"environment": "staging"}, {"domain": "staging.example.com"}])
async def test_repeated_environment_or_domain_is_a_conflict(
    client, headers, create_app, env_body, change
):
    app = await create_app()

    response = await client.post(
        f"/apps/{app['id']}/envs", headers=headers["admin"], json=env_body | change
    )

    assert response.status_code == 409


# --- Variáveis ---


@pytest.fixture
async def vars_url(create_app, client, headers, env_body):
    """URL das variáveis de uma app que tem staging e prod, mas não dev."""
    app = await create_app()
    await client.post(f"/apps/{app['id']}/envs", headers=headers["admin"], json=env_body)
    return f"/apps/{app['id']}/envs/{{}}/vars"


def var(key="API_KEY", value="valor-sigiloso", secret=True) -> dict:
    return {"key": key, "value": value, "isSecret": secret}


async def test_secret_value_is_encrypted_and_never_returned(client, headers, vars_url, session):
    url = vars_url.format("staging")

    saved = await client.post(url, headers=headers["admin"], json=var())
    listed = await client.get(url, headers=headers["admin"])

    assert saved.status_code == 200
    assert saved.json()["value"] == MASK
    assert listed.json() == [saved.json()]
    assert "valor-sigiloso" not in saved.text + listed.text
    stored = (await session.scalars(select(EnvVar))).one()
    assert "valor-sigiloso" not in stored.value
    assert decrypt_secret(stored.value) == "valor-sigiloso"
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "env_update"))
    assert log.target == "portal-api (staging)"
    assert "API_KEY" in log.details
    assert "valor-sigiloso" not in log.details


async def test_public_value_is_returned(client, headers, vars_url):
    url = vars_url.format("staging")

    saved = await client.post(url, headers=headers["admin"], json=var("LOG", "debug", False))

    body = saved.json()
    assert body.pop("id")
    assert body.pop("updatedAt")
    assert body.pop("appId") in url
    assert body == {"environment": "staging", "key": "LOG", "value": "debug", "isSecret": False}


async def test_saving_same_key_replaces_the_value(client, headers, vars_url, session):
    url = vars_url.format("staging")
    first = await client.post(url, headers=headers["admin"], json=var(value="antigo"))
    second = await client.post(url, headers=headers["admin"], json=var(value="novo"))

    assert first.json()["id"] == second.json()["id"]
    assert decrypt_secret((await session.scalars(select(EnvVar))).one().value) == "novo"


async def test_mask_is_not_saved_over_the_real_secret(client, headers, vars_url, session):
    """Um formulário reenviado com o valor mascarado apagaria o segredo."""
    url = vars_url.format("staging")
    await client.post(url, headers=headers["admin"], json=var())

    response = await client.post(url, headers=headers["admin"], json=var(value=MASK))

    assert response.status_code == 422
    assert decrypt_secret((await session.scalars(select(EnvVar))).one().value) == "valor-sigiloso"


async def test_environments_do_not_share_variables(client, headers, vars_url):
    await client.post(vars_url.format("staging"), headers=headers["admin"], json=var())

    assert (await client.get(vars_url.format("prod"), headers=headers["admin"])).json() == []


async def test_removes_variable(client, headers, vars_url, session):
    url = vars_url.format("staging")
    saved = (await client.post(url, headers=headers["developer"], json=var())).json()

    response = await client.delete(f"{url}/{saved['id']}", headers=headers["developer"])

    assert response.status_code == 204
    assert (await client.get(url, headers=headers["admin"])).json() == []
    logs = await session.scalars(select(AuditLog).where(AuditLog.action == "env_update"))
    assert len(logs.all()) == 2


async def test_developer_cannot_reach_prod_variable_through_staging(client, headers, vars_url):
    saved = (
        await client.post(vars_url.format("prod"), headers=headers["admin"], json=var())
    ).json()

    response = await client.delete(
        f"{vars_url.format('staging')}/{saved['id']}", headers=headers["developer"]
    )

    assert response.status_code == 404
    assert len((await client.get(vars_url.format("prod"), headers=headers["admin"])).json()) == 1


@pytest.mark.parametrize(
    ("role", "environment", "expected"),
    [
        ("admin", "prod", 200),
        ("developer", "staging", 200),
        ("developer", "prod", 403),
        ("viewer", "staging", 403),
    ],
)
async def test_who_can_change_variables(client, headers, vars_url, role, environment, expected):
    url = vars_url.format(environment)

    saved = await client.post(url, headers=headers[role], json=var())
    removed = await client.delete(f"{url}/nao-existe", headers=headers[role])

    assert saved.status_code == expected
    assert removed.status_code == (404 if expected == 200 else 403)


async def test_everyone_can_list_masked_variables(client, headers, vars_url):
    await client.post(vars_url.format("prod"), headers=headers["admin"], json=var())

    response = await client.get(vars_url.format("prod"), headers=headers["viewer"])

    assert [item["value"] for item in response.json()] == [MASK]


async def test_environment_not_configured_returns_404(client, headers, vars_url):
    url = vars_url.format("dev")

    assert (await client.get(url, headers=headers["admin"])).status_code == 404
    assert (await client.post(url, headers=headers["admin"], json=var())).status_code == 404


@pytest.mark.parametrize(
    "change", [{"key": "1ABC"}, {"key": "A-B"}, {"key": ""}, {"value": "a\0b"}, {"key": "A" * 129}]
)
async def test_invalid_variable_is_rejected(client, headers, vars_url, change):
    response = await client.post(
        vars_url.format("staging"), headers=headers["admin"], json=var() | change
    )

    assert response.status_code == 422
    assert "valor-sigiloso" not in response.text


# --- Edição ---


async def test_edits_the_stack(client, headers, create_app):
    app = await create_app()

    response = await client.patch(
        f"/apps/{app['id']}", headers=headers["developer"], json={"stack": "Django"}
    )
    denied = await client.patch(
        f"/apps/{app['id']}", headers=headers["viewer"], json={"stack": "x"}
    )

    assert (response.status_code, response.json()["stack"]) == (200, "Django")
    assert denied.status_code == 403


async def test_edits_only_the_environment_fields_sent(client, headers, create_app, session):
    app = await create_app()

    response = await client.patch(
        f"/apps/{app['id']}/envs/staging",
        headers=headers["developer"],
        json={"domain": "Novo.example.com", "port": 8080},
    )

    assert response.status_code == 200
    (env,) = response.json()["environments"]
    assert (env["domain"], env["port"], env["branch"]) == ("novo.example.com", 8080, "develop")
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "app_env_update"))
    assert log.target == "portal-api (staging)"
    assert "domain=novo.example.com" in log.details


async def test_saving_the_same_domain_is_not_a_conflict(client, headers, create_app):
    app = await create_app()

    response = await client.patch(
        f"/apps/{app['id']}/envs/staging",
        headers=headers["admin"],
        json={"domain": "staging.example.com", "branch": "main"},
    )

    assert response.status_code == 200


async def test_invalid_environment_edits(client, headers, create_app, env_body):
    app = await create_app()
    await client.post(f"/apps/{app['id']}/envs", headers=headers["admin"], json=env_body)

    async def status(env="staging", role="admin", **body):
        url = f"/apps/{app['id']}/envs/{env}"
        return (await client.patch(url, headers=headers[role], json=body)).status_code

    assert await status(domain="api.example.com") == 409
    assert await status(port=0) == 422
    assert await status(env="dev", port=80) == 404
    assert await status(env="prod", role="developer", port=80) == 403


async def test_server_in_use_cannot_be_deleted(client, headers, create_app, server):
    await create_app()

    response = await client.delete(f"/servers/{server.id}", headers=headers["admin"])

    assert response.status_code == 409
    assert "portal-api (staging)" in response.json()["detail"]
