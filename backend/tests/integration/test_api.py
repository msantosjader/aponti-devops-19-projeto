import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.store import SQLiteStore, store

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    """Usa um SQLite temporário em cada teste para não tocar no backend/trilho.db local."""
    temp_db = SQLiteStore(tmp_path / "test_trilho.db")
    monkeypatch.setattr(store, "db_path", temp_db.db_path)
    yield


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_list_and_preview_cookbooks():
    response = client.get("/api/v1/cookbooks")
    assert response.status_code == 200
    ids = [item["id"] for item in response.json()]
    assert "fastapi-python" in ids
    assert "react-vite" in ids
    assert "nextjs" in ids
    assert "django" in ids

    preview = client.post(
        "/api/v1/cookbooks/fastapi-python/preview",
        json={
            "app_name": "api-demo",
            "repo_full_name": "terabits/api-demo",
            "branch": "main",
            "port": 8000,
        },
    )
    assert preview.status_code == 200
    files = {item["output"]: item["content"] for item in preview.json()["files"]}
    assert "Dockerfile" in files
    assert "ghcr.io/terabits/api-demo" in files["docker-compose.yml"]
    assert "${{ github.sha }}" in files[".github/workflows/deploy.yml"]


def test_cookbook_not_found():
    response = client.post(
        "/api/v1/cookbooks/inexistente/preview",
        json={"app_name": "api-demo", "repo_full_name": "terabits/api-demo"},
    )
    assert response.status_code == 404


def test_server_app_deploy_and_rollback_flow(monkeypatch):
    monkeypatch.setattr(
        "app.api.v1.endpoints.servers.test_ssh_connection",
        lambda **kwargs: (True, "SSH conectado com sucesso."),
    )
    monkeypatch.setattr(
        "app.api.v1.endpoints.apps.deploy_build_on_vps",
        lambda **kwargs: {
            "ok": True,
            "tag": kwargs.get("image_tag") or "auto-sha",
            "logs": ["build ok", "container started"],
        },
    )
    monkeypatch.setattr(
        "app.api.v1.endpoints.apps.rollback_on_vps",
        lambda **kwargs: {"ok": True, "logs": ["rollback ok"]},
    )
    monkeypatch.setattr(
        "app.api.v1.endpoints.apps.stop_container_on_vps",
        lambda **kwargs: {"ok": True, "logs": ["stopped"]},
    )
    monkeypatch.setattr(
        "app.api.v1.endpoints.apps.remove_container_on_vps",
        lambda **kwargs: {"ok": True, "logs": []},
    )
    server_res = client.post(
        "/api/v1/servers",
        json={
            "name": "oci-vps-teste",
            "host": "203.0.113.10",
            "port": 22,
            "ssh_user": "ubuntu",
            "ssh_key": "FAKE-SSH-KEY-FOR-TEST-ONLY",
        },
    )
    assert server_res.status_code == 201
    server = server_res.json()
    assert server["has_ssh_key"] is True
    assert "ssh_key" not in server

    test_res = client.post(f"/api/v1/servers/{server['id']}/test")
    assert test_res.status_code == 200
    assert test_res.json()["status"] == "online"

    app_res = client.post(
        "/api/v1/apps",
        json={
            "name": "portal-cliente",
            "repo_full_name": "terabits/portal-cliente",
            "branch": "main",
            "cookbook_id": "react-vite",
            "server_id": server["id"],
        },
    )
    assert app_res.status_code == 201
    app_data = app_res.json()
    assert app_data["port"] == 8080

    env_res = client.put(
        f"/api/v1/apps/{app_data['id']}/env",
        json={"env_vars": {"VITE_API_URL": "https://api.exemplo.com", "PORT": "8080"}},
    )
    assert env_res.status_code == 200
    assert env_res.json()["env_keys"] == ["PORT", "VITE_API_URL"]

    deploy1 = client.post(f"/api/v1/apps/{app_data['id']}/deploy", json={"image_tag": "sha-111"})
    assert deploy1.status_code == 201
    deploy2 = client.post(f"/api/v1/apps/{app_data['id']}/deploy", json={"image_tag": "sha-222"})
    assert deploy2.status_code == 201

    rollback = client.post(f"/api/v1/deployments/{deploy1.json()['id']}/rollback")
    assert rollback.status_code == 201
    assert rollback.json()["image_tag"] == "sha-111"
    assert rollback.json()["action"] == "rollback"

    logs = client.get(f"/api/v1/apps/{app_data['id']}/logs")
    assert logs.status_code == 200
    assert len(logs.json()["lines"]) >= 3

    stopped = client.post(f"/api/v1/apps/{app_data['id']}/stop")
    assert stopped.status_code == 200
    assert stopped.json()["status"] == "stopped"


def test_github_connect_list_and_prepare_pr(monkeypatch):
    monkeypatch.setattr("app.services.github.get_user", lambda token: {"login": "octocat"})
    monkeypatch.setattr(
        "app.services.github.list_repos",
        lambda token: [
            {"full_name": "terabits/api-demo", "default_branch": "main", "private": False}
        ],
    )
    monkeypatch.setattr(
        "app.services.github.prepare_repo_pr",
        lambda token, **kwargs: {
            "number": 42,
            "url": "https://github.com/terabits/api-demo/pull/42",
            "branch": kwargs["head_branch"],
        },
    )

    connect = client.post("/api/v1/github/connect", json={"token": "fake-token-for-unit-test"})
    assert connect.status_code == 200
    assert connect.json()["connected"] is True
    assert connect.json()["login"] == "octocat"
    assert "token" not in connect.json()

    repos = client.get("/api/v1/github/repos")
    assert repos.status_code == 200
    assert repos.json()[0]["full_name"] == "terabits/api-demo"

    server = client.post(
        "/api/v1/servers",
        json={
            "name": "vps-gh-test",
            "host": "203.0.113.20",
            "port": 22,
            "ssh_user": "ubuntu",
            "ssh_key": "FAKE-SSH-KEY-FOR-TEST-ONLY",
        },
    ).json()
    app_data = client.post(
        "/api/v1/apps",
        json={
            "name": "api-demo",
            "repo_full_name": "terabits/api-demo",
            "branch": "main",
            "cookbook_id": "fastapi-python",
            "server_id": server["id"],
        },
    ).json()

    pr = client.post(f"/api/v1/apps/{app_data['id']}/prepare-repo")
    assert pr.status_code == 201
    assert pr.json()["pr_number"] == 42

    disconnect = client.delete("/api/v1/github/disconnect")
    assert disconnect.status_code == 200
    assert disconnect.json()["connected"] is False


def test_repo_analyze_and_webhook_deploy(monkeypatch):
    monkeypatch.setattr("app.services.github.get_user", lambda token: {"login": "octocat"})
    monkeypatch.setattr(
        "app.services.github.analyze_repo",
        lambda token, owner, repo, branch: {
            "repo_full_name": f"{owner}/{repo}",
            "branch": branch,
            "detected_stack": "React / Vite (Node.js)",
            "suggested_cookbook": "react-vite",
            "existing_files": ["Dockerfile"],
            "warnings": ["Arquivos já existentes serão atualizados no PR: Dockerfile."],
        },
    )

    client.post("/api/v1/github/connect", json={"token": "fake-token-for-unit-test"})
    analysis = client.get("/api/v1/github/repos/linhasecolunas/portal/analyze?branch=main")
    assert analysis.status_code == 200
    assert analysis.json()["suggested_cookbook"] == "react-vite"
    assert "Dockerfile" in analysis.json()["existing_files"]
    client.delete("/api/v1/github/disconnect")

    server = client.post(
        "/api/v1/servers",
        json={
            "name": "vps-webhook",
            "host": "203.0.113.30",
            "port": 22,
            "ssh_user": "ubuntu",
            "ssh_key": "FAKE-SSH-KEY-FOR-TEST-ONLY",
        },
    ).json()
    app_data = client.post(
        "/api/v1/apps",
        json={
            "name": "site-webhook",
            "repo_full_name": "linhasecolunas/portal",
            "branch": "main",
            "cookbook_id": "react-vite",
            "server_id": server["id"],
        },
    ).json()

    # Sem token -> 401
    unauthorized = client.post(
        f"/api/v1/webhooks/deploy/{app_data['id']}", json={"image_tag": "sha-bad"}
    )
    assert unauthorized.status_code == 401

    token_res = client.post(f"/api/v1/apps/{app_data['id']}/webhook-token/rotate")
    assert token_res.status_code == 200
    webhook_token = token_res.json()["webhook_token"]

    ok = client.post(
        f"/api/v1/webhooks/deploy/{app_data['id']}",
        json={"image_tag": "sha-ok-999"},
        headers={"Authorization": f"Bearer {webhook_token}"},
    )
    assert ok.status_code == 201
    assert ok.json()["image_tag"] == "sha-ok-999"


def test_create_cookbook_in_temp_dir(tmp_path, monkeypatch):
    from app.core.config import settings

    cookbooks_dir = tmp_path / "cookbooks"
    cookbooks_dir.mkdir()
    monkeypatch.setattr(settings, "cookbooks_dir", cookbooks_dir)

    res = client.post(
        "/api/v1/cookbooks",
        json={
            "id": "python-generic",
            "name": "Python (Genérico)",
            "stack": "Python 3.13",
            "default_port": 8000,
            "files": [
                {
                    "output": "Dockerfile",
                    "purpose": "Empacota a aplicação.",
                    "content": 'FROM python:3.13-slim\nCMD ["python", "main.py"]\n',
                }
            ],
        },
    )
    assert res.status_code == 201
    assert res.json()["id"] == "python-generic"

    listing = client.get("/api/v1/cookbooks")
    assert listing.status_code == 200
    assert listing.json()[0]["id"] == "python-generic"

    dup = client.post(
        "/api/v1/cookbooks",
        json={
            "id": "python-generic",
            "name": "Duplicado",
            "stack": "Python 3.13",
            "files": [{"output": "Dockerfile", "content": "FROM python:3.13-slim\n"}],
        },
    )
    assert dup.status_code == 409


def test_encryption_at_rest_and_delete_endpoints(tmp_path, monkeypatch):
    from cryptography.fernet import Fernet

    monkeypatch.setenv("TRILHO_ENCRYPTION_KEY", Fernet.generate_key().decode("ascii"))
    monkeypatch.setattr(
        "app.api.v1.endpoints.apps.remove_container_on_vps",
        lambda **kwargs: {"ok": True, "logs": []},
    )
    temp_server = client.post(
        "/api/v1/servers",
        json={
            "name": "vps-enc",
            "host": "203.0.113.50",
            "port": 22,
            "ssh_user": "ubuntu",
            "ssh_key": "SUPER-SECRET-SSH-KEY",
        },
    ).json()

    # Garante que no SQLite não está em texto puro.
    with store._connect() as conn:
        raw_row = conn.execute(
            "SELECT ssh_key FROM servers WHERE id = ?", (temp_server["id"],)
        ).fetchone()
    assert raw_row["ssh_key"].startswith("enc:v1:")
    assert "SUPER-SECRET-SSH-KEY" not in raw_row["ssh_key"]
    assert store.get_server_with_key(temp_server["id"])["ssh_key"] == "SUPER-SECRET-SSH-KEY"

    app_data = client.post(
        "/api/v1/apps",
        json={
            "name": "app-enc",
            "repo_full_name": "linhasecolunas/portal",
            "branch": "main",
            "cookbook_id": "nextjs",
            "server_id": temp_server["id"],
        },
    ).json()
    client.put(
        f"/api/v1/apps/{app_data['id']}/env",
        json={"env_vars": {"APP_SAMPLE_VAR": "fake-value-123"}},
    )
    with store._connect() as conn:
        raw_env = conn.execute(
            "SELECT value FROM app_env_vars WHERE app_id = ? AND key = 'APP_SAMPLE_VAR'",
            (app_data["id"],),
        ).fetchone()
    assert raw_env["value"].startswith("enc:v1:")
    assert store.get_runtime_env_vars(app_data["id"])["APP_SAMPLE_VAR"] == "fake-value-123"

    # Servidor em uso não pode ser removido -> 409.
    assert client.delete(f"/api/v1/servers/{temp_server['id']}").status_code == 409

    # Remove env var, app e depois servidor.
    del_env = client.delete(f"/api/v1/apps/{app_data['id']}/env/APP_SAMPLE_VAR")
    assert del_env.status_code == 200
    assert del_env.json()["env_keys"] == []

    assert client.delete(f"/api/v1/apps/{app_data['id']}").status_code == 204
    assert client.delete(f"/api/v1/servers/{temp_server['id']}").status_code == 204


def test_parse_used_ports_and_free_port_endpoint(monkeypatch):
    from app.services.ssh import _parse_used_ports

    sample = "0.0.0.0:2222->22/tcp\n127.0.0.1:8080->8080/tcp\n127.0.0.1:9000-9001->9000-9001/tcp\n"
    parsed = _parse_used_ports(sample)
    assert 2222 in parsed
    assert 8080 in parsed
    assert 9000 in parsed
    assert 9001 in parsed

    monkeypatch.setattr(
        "app.api.v1.endpoints.servers.find_free_port_on_vps",
        lambda **kwargs: (8081, [8000, 8080]),
    )
    server = client.post(
        "/api/v1/servers",
        json={
            "name": "vps-ports",
            "host": "127.0.0.1",
            "port": 2222,
            "ssh_user": "root",
            "ssh_key": "FAKE-SSH-KEY-FOR-TEST-ONLY",
        },
    ).json()
    res = client.get(f"/api/v1/servers/{server['id']}/free-port?preferred=8080")
    assert res.status_code == 200
    assert res.json()["suggested_port"] == 8081
