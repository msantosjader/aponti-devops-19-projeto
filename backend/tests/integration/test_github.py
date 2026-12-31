import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog, GitHubIntegration
from app.infrastructure.github import client as github_client
from app.infrastructure.security.crypto import decrypt_secret

TOKEN = "ghp_" + "a" * 32 + "WXYZ"
OTHER_TOKEN = "ghp_" + "b" * 32 + "1234"
CLASSIC_SCOPES = {"X-OAuth-Scopes": "repo, read:packages"}


def repo(name: str, *, owner="Terabits", archived=False) -> dict:
    return {
        "full_name": f"{owner}/{name}",
        "default_branch": "main",
        "archived": archived,
        "owner": {"login": owner},
    }


class FakeGitHub:
    """GitHub simulado na camada HTTP: rota -> resposta, com registro dos pedidos."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.routes: dict[str, httpx.Response | Exception] = {
            "/user": httpx.Response(200, json={"login": "bot"}, headers=CLASSIC_SCOPES),
            "/users/terabits": httpx.Response(
                200, json={"login": "Terabits", "type": "Organization"}
            ),
        }

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path = request.url.path
        if "page" in request.url.params:
            path += f"?page={request.url.params['page']}"
        result = self.routes.get(path, httpx.Response(404, json={"message": "Not Found"}))
        if isinstance(result, Exception):
            raise result
        return result


@pytest.fixture
def github(monkeypatch):
    fake = FakeGitHub()
    monkeypatch.setattr(github_client, "build_transport", lambda: httpx.MockTransport(fake))
    monkeypatch.setattr(settings, "encryption_key", SecretStr(Fernet.generate_key().decode()))
    return fake


@pytest.fixture
async def admin(add_user):
    return await add_user(email="admin@example.com", role=UserRole.ADMIN)


@pytest.fixture
def headers(admin, auth_headers):
    return auth_headers(admin)


@pytest.fixture
def save(client, headers):
    async def _save(organization="terabits", token=TOKEN):
        return await client.put(
            "/integrations/github",
            headers=headers,
            json={"organization": organization, "token": token},
        )

    return _save


async def stored(session) -> list[GitHubIntegration]:
    return list(await session.scalars(select(GitHubIntegration)))


# --- Configuração ---


async def test_shows_disconnected_before_configuration(client, headers):
    response = await client.get("/integrations/github", headers=headers)

    assert response.status_code == 200
    assert response.json() == {
        "organization": "",
        "tokenMasked": "",
        "status": "disconnected",
        "scopes": [],
        "updatedAt": None,
        "updatedBy": None,
    }


async def test_admin_saves_integration(client, headers, admin, github, save, session):
    response = await save()

    assert response.status_code == 200
    body = response.json()
    assert body.pop("updatedAt")
    assert body == {
        "organization": "Terabits",  # grafia oficial do GitHub
        "tokenMasked": "ghp_••••••••WXYZ",
        "status": "connected",
        "scopes": ["repo", "read:packages"],
        "updatedBy": admin.email,
    }
    shown = await client.get("/integrations/github", headers=headers)
    assert shown.json() == response.json()
    assert TOKEN not in shown.text
    assert github.requests[0].headers["Authorization"] == f"Bearer {TOKEN}"

    integration = (await stored(session))[0]
    assert TOKEN not in integration.token_encrypted
    assert decrypt_secret(integration.token_encrypted) == TOKEN
    log = (await session.scalars(select(AuditLog))).one()
    assert (log.action, log.actor, log.target) == ("integration_update", admin.email, "Terabits")
    assert TOKEN not in log.details


async def test_saving_again_replaces_the_token(github, save, session):
    await save()
    await save(token=OTHER_TOKEN)

    (integration,) = await stored(session)
    assert decrypt_secret(integration.token_encrypted) == OTHER_TOKEN


async def test_token_refused_by_github_is_not_saved(github, save, session):
    github.routes["/user"] = httpx.Response(401, json={"message": "Bad credentials"})

    response = await save()

    assert response.status_code == 400
    assert await stored(session) == []


@pytest.mark.parametrize(
    ("scopes", "missing"),
    [("repo", "read:packages"), ("read:packages", "repo"), ("", "repo, read:packages")],
)
async def test_token_without_required_scope_is_rejected(github, save, scopes, missing):
    github.routes["/user"] = httpx.Response(200, json={}, headers={"X-OAuth-Scopes": scopes})

    response = await save()

    assert response.status_code == 400
    assert missing in response.json()["detail"]


async def test_write_packages_scope_also_allows_reading(github, save):
    github.routes["/user"] = httpx.Response(
        200, json={}, headers={"X-OAuth-Scopes": "repo, write:packages"}
    )

    assert (await save()).status_code == 200


async def test_fine_grained_token_is_rejected_because_ghcr_refuses_it(github, save):
    response = await save(token="github_pat_" + "a" * 40)

    assert response.status_code == 400
    assert "clássico" in response.json()["detail"]
    assert github.requests == []


async def test_unknown_organization_is_rejected(github, save):
    response = await save(organization="nao-existe")

    assert response.status_code == 400
    assert "nao-existe" in response.json()["detail"]


@pytest.mark.parametrize(
    "failure",
    [httpx.ConnectError("sem rede"), httpx.ReadTimeout("lento"), httpx.Response(503)],
)
async def test_github_outage_is_a_gateway_error(github, save, session, failure):
    github.routes["/user"] = failure

    assert (await save()).status_code == 502
    assert await stored(session) == []


@pytest.mark.parametrize("organization", ["", "../user", "org/repo", "a b", "x" * 40])
async def test_invalid_organization_name_never_reaches_github(github, save, organization):
    assert (await save(organization=organization)).status_code == 422
    assert github.requests == []


@pytest.mark.parametrize("token", ["ghp_curto", TOKEN + "x" * 300, TOKEN + "\nX-Injetado: 1"])
async def test_malformed_token_is_not_echoed_in_the_error(github, save, token):
    response = await save(token=token)

    assert response.status_code == 422
    assert "ghp_" not in response.text


@pytest.mark.parametrize("role", [UserRole.DEVELOPER, UserRole.VIEWER])
async def test_only_admin_accesses_the_integration(client, add_user, auth_headers, github, role):
    headers = auth_headers(await add_user(role=role))
    body = {"organization": "terabits", "token": TOKEN}

    assert (await client.get("/integrations/github", headers=headers)).status_code == 403
    response = await client.put("/integrations/github", headers=headers, json=body)
    assert response.status_code == 403


# --- Repositórios ---


async def test_developer_lists_repositories_with_branches(
    client, add_user, auth_headers, github, save
):
    await save()
    github.routes |= {
        "/orgs/Terabits/repos": httpx.Response(
            200, json=[repo("Portal-Web"), repo("antigo", archived=True)]
        ),
        "/repos/Terabits/Portal-Web/branches": httpx.Response(
            200, json=[{"name": "main"}, {"name": "develop"}]
        ),
    }

    response = await client.get("/github/repos", headers=auth_headers(await add_user()))

    assert response.status_code == 200
    assert response.json() == [
        {
            "fullName": "Terabits/Portal-Web",
            "defaultBranch": "main",
            "branches": ["main", "develop"],
            "suggestedImage": "ghcr.io/terabits/portal-web",  # o GHCR exige minúsculas
        }
    ]


async def test_follows_github_pagination(client, headers, github, save):
    await save()
    next_page = "https://api.github.com/orgs/Terabits/repos?page=2"
    github.routes |= {
        "/orgs/Terabits/repos": httpx.Response(
            200, json=[repo("b")], headers={"Link": f'<{next_page}>; rel="next"'}
        ),
        "/orgs/Terabits/repos?page=2": httpx.Response(200, json=[repo("a")]),
        "/repos/Terabits/a/branches": httpx.Response(200, json=[]),
        "/repos/Terabits/b/branches": httpx.Response(200, json=[]),
    }

    response = await client.get("/github/repos", headers=headers)

    assert [item["fullName"] for item in response.json()] == ["Terabits/a", "Terabits/b"]


async def test_personal_account_lists_only_its_own_repositories(client, headers, github, save):
    github.routes["/users/ana"] = httpx.Response(200, json={"login": "ana", "type": "User"})
    await save(organization="ana")
    github.routes |= {
        "/user/repos": httpx.Response(
            200, json=[repo("site", owner="ana"), repo("outro", owner="bot")]
        ),
        "/repos/ana/site/branches": httpx.Response(200, json=[{"name": "main"}]),
    }

    response = await client.get("/github/repos", headers=headers)

    assert [item["fullName"] for item in response.json()] == ["ana/site"]


async def test_listing_without_integration_explains_what_to_do(client, headers, github):
    response = await client.get("/github/repos", headers=headers)

    assert response.status_code == 409
    assert "GitHub" in response.json()["detail"]


async def test_revoked_token_does_not_look_like_an_expired_session(client, headers, github, save):
    """Um 401 aqui faria o frontend deslogar o usuário da plataforma."""
    await save()
    github.routes["/orgs/Terabits/repos"] = httpx.Response(401)

    assert (await client.get("/github/repos", headers=headers)).status_code == 502


async def test_viewer_cannot_list_repositories(client, add_user, auth_headers):
    headers = auth_headers(await add_user(role=UserRole.VIEWER))

    assert (await client.get("/github/repos", headers=headers)).status_code == 403
