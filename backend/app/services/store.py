from datetime import UTC, datetime
from typing import Any
from uuid import uuid4


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


class InMemoryStore:
    """Armazenamento em memória para o MVP inicial (substituível por SQLite)."""

    def __init__(self) -> None:
        self.servers: dict[str, dict[str, Any]] = {}
        self.apps: dict[str, dict[str, Any]] = {}
        self.deployments: dict[str, dict[str, Any]] = {}
        self.logs: dict[str, list[str]] = {}
        self.github_token: str | None = None
        self.github_login: str | None = None
        self.github_connected_at: str | None = None

    # --- GitHub (token mantido apenas em memória no MVP) ---
    def set_github_connection(self, token: str, login: str) -> dict[str, Any]:
        self.github_token = token
        self.github_login = login
        self.github_connected_at = _now_iso()
        return self.get_github_status()

    def clear_github_connection(self) -> dict[str, Any]:
        self.github_token = None
        self.github_login = None
        self.github_connected_at = None
        return self.get_github_status()

    def get_github_status(self) -> dict[str, Any]:
        return {
            "connected": self.github_token is not None,
            "login": self.github_login,
            "connected_at": self.github_connected_at,
        }

    # --- Servidores ---
    def create_server(
        self,
        *,
        name: str,
        host: str,
        port: int,
        ssh_user: str,
        ssh_key: str,
    ) -> dict[str, Any]:
        server_id = str(uuid4())
        # Nunca devolvemos a chave SSH na resposta da API.
        record = {
            "id": server_id,
            "name": name,
            "host": host,
            "port": port,
            "ssh_user": ssh_user,
            "has_ssh_key": bool(ssh_key.strip()),
            "status": "untested",
            "last_checked_at": None,
            "created_at": _now_iso(),
        }
        self.servers[server_id] = record
        return record

    def list_servers(self) -> list[dict[str, Any]]:
        return list(self.servers.values())

    def get_server(self, server_id: str) -> dict[str, Any] | None:
        return self.servers.get(server_id)

    def mark_server_tested(self, server_id: str) -> dict[str, Any] | None:
        server = self.servers.get(server_id)
        if server is None:
            return None
        server["status"] = "simulated_ok"
        server["last_checked_at"] = _now_iso()
        return server

    # --- Aplicações ---
    def create_app(
        self,
        *,
        name: str,
        repo_full_name: str,
        branch: str,
        cookbook_id: str,
        server_id: str,
        port: int,
        healthcheck_path: str,
    ) -> dict[str, Any]:
        app_id = str(uuid4())
        record = {
            "id": app_id,
            "name": name,
            "repo_full_name": repo_full_name,
            "branch": branch,
            "cookbook_id": cookbook_id,
            "server_id": server_id,
            "port": port,
            "healthcheck_path": healthcheck_path,
            "active_tag": None,
            "status": "configured",
            "env_keys": [],
            "created_at": _now_iso(),
        }
        self.apps[app_id] = record
        self.logs[app_id] = [f"[{_now_iso()}] Aplicação '{name}' cadastrada."]
        return record

    def list_apps(self) -> list[dict[str, Any]]:
        return list(self.apps.values())

    def get_app(self, app_id: str) -> dict[str, Any] | None:
        return self.apps.get(app_id)

    def update_env_keys(self, app_id: str, env_vars: dict[str, str]) -> dict[str, Any] | None:
        app = self.apps.get(app_id)
        if app is None:
            return None
        # Guarda apenas os nomes das variáveis na resposta para não vazar valores.
        app["env_keys"] = sorted(env_vars.keys())
        self.logs.setdefault(app_id, []).append(
            f"[{_now_iso()}] Variáveis de ambiente atualizadas ({len(env_vars)} chaves)."
        )
        return app

    # --- Deploys ---
    def create_deployment(
        self,
        *,
        app_id: str,
        image_tag: str,
        action: str = "deploy",
    ) -> dict[str, Any] | None:
        app = self.apps.get(app_id)
        if app is None:
            return None
        deploy_id = str(uuid4())
        record = {
            "id": deploy_id,
            "app_id": app_id,
            "image_tag": image_tag,
            "action": action,
            "status": "healthy",
            "healthcheck_http": 200,
            "created_at": _now_iso(),
        }
        self.deployments[deploy_id] = record
        app["active_tag"] = image_tag
        app["status"] = "healthy"
        self.logs.setdefault(app_id, []).extend(
            [
                f"[{_now_iso()}] {action.upper()} iniciado para tag '{image_tag}'.",
                f"[{_now_iso()}] Pull simulado de ghcr.io/{app['repo_full_name']}:{image_tag}.",
                f"[{_now_iso()}] Health check {app['healthcheck_path']} -> HTTP 200.",
            ]
        )
        return record

    def list_deployments(self, app_id: str) -> list[dict[str, Any]]:
        return [d for d in reversed(list(self.deployments.values())) if d["app_id"] == app_id]

    def get_deployment(self, deploy_id: str) -> dict[str, Any] | None:
        return self.deployments.get(deploy_id)

    def get_logs(self, app_id: str, tail: int = 100) -> list[str]:
        return self.logs.get(app_id, [])[-tail:]


store = InMemoryStore()
