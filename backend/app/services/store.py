import hmac
import secrets
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from app.core.config import settings
from app.services.crypto import decrypt_secret, encrypt_secret


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS servers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    host TEXT NOT NULL,
    port INTEGER NOT NULL,
    ssh_user TEXT NOT NULL,
    ssh_key TEXT NOT NULL,
    status TEXT NOT NULL,
    last_checked_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS apps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    repo_full_name TEXT NOT NULL,
    branch TEXT NOT NULL,
    cookbook_id TEXT NOT NULL,
    server_id TEXT NOT NULL,
    port INTEGER NOT NULL,
    healthcheck_path TEXT NOT NULL,
    webhook_token TEXT NOT NULL,
    active_tag TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers (id)
);

CREATE TABLE IF NOT EXISTS app_env_vars (
    app_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('runtime', 'build')),
    PRIMARY KEY (app_id, key),
    FOREIGN KEY (app_id) REFERENCES apps (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS deployments (
    id TEXT PRIMARY KEY,
    app_id TEXT NOT NULL,
    image_tag TEXT NOT NULL,
    action TEXT NOT NULL,
    status TEXT NOT NULL,
    healthcheck_http INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (app_id) REFERENCES apps (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id TEXT NOT NULL,
    line TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (app_id) REFERENCES apps (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS github_connection (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    token TEXT NOT NULL,
    login TEXT NOT NULL,
    connected_at TEXT NOT NULL
);
"""


class SQLiteStore:
    """Persistência local em SQLite (stdlib) para o MVP do Trilho.

    Nota: a criptografia em repouso (Fernet) para ssh_key, token do GitHub e
    env vars fica como próximo passo (ver docs/BACKLOG.md).
    """

    def __init__(self, db_path: Path | str | None = None) -> None:
        self.db_path = str(db_path if db_path is not None else settings.db_path)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init_db(self) -> None:
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQL)

    # --- GitHub ---
    @property
    def github_token(self) -> str | None:
        with self._connect() as conn:
            row = conn.execute("SELECT token FROM github_connection WHERE id = 1").fetchone()
            return decrypt_secret(row["token"]) if row else None

    def set_github_connection(self, token: str, login: str) -> dict[str, Any]:
        now = _now_iso()
        encrypted = encrypt_secret(token)
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO github_connection (id, token, login, connected_at)
                VALUES (1, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    token = excluded.token,
                    login = excluded.login,
                    connected_at = excluded.connected_at
                """,
                (encrypted, login, now),
            )
        return self.get_github_status()

    def clear_github_connection(self) -> dict[str, Any]:
        with self._connect() as conn:
            conn.execute("DELETE FROM github_connection WHERE id = 1")
        return self.get_github_status()

    def get_github_status(self) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT login, connected_at FROM github_connection WHERE id = 1"
            ).fetchone()
        if not row:
            return {"connected": False, "login": None, "connected_at": None}
        return {
            "connected": True,
            "login": row["login"],
            "connected_at": row["connected_at"],
        }

    # --- Servidores ---
    def _server_row(self, row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "name": row["name"],
            "host": row["host"],
            "port": row["port"],
            "ssh_user": row["ssh_user"],
            "has_ssh_key": bool(row["ssh_key"].strip()),
            "status": row["status"],
            "last_checked_at": row["last_checked_at"],
            "created_at": row["created_at"],
        }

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
        now = _now_iso()
        encrypted_key = encrypt_secret(ssh_key)
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO servers (id, name, host, port, ssh_user, ssh_key, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'untested', ?)
                """,
                (server_id, name, host, port, ssh_user, encrypted_key, now),
            )
            row = conn.execute("SELECT * FROM servers WHERE id = ?", (server_id,)).fetchone()
        return self._server_row(row)

    def list_servers(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM servers ORDER BY created_at DESC").fetchall()
        return [self._server_row(row) for row in rows]

    def get_server(self, server_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM servers WHERE id = ?", (server_id,)).fetchone()
        return self._server_row(row) if row else None

    def get_server_with_key(self, server_id: str) -> dict[str, Any] | None:
        """Uso interno apenas: nunca retornar ssh_key em endpoints HTTP."""
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM servers WHERE id = ?", (server_id,)).fetchone()
        if not row:
            return None
        data = dict(row)
        data["ssh_key"] = decrypt_secret(data["ssh_key"])
        return data

    def delete_server(self, server_id: str) -> str:
        """Remove um servidor. Retorna 'ok', 'not_found' ou 'in_use'."""
        with self._connect() as conn:
            in_use = conn.execute(
                "SELECT 1 FROM apps WHERE server_id = ? LIMIT 1",
                (server_id,),
            ).fetchone()
            if in_use:
                return "in_use"
            cur = conn.execute("DELETE FROM servers WHERE id = ?", (server_id,))
            return "ok" if cur.rowcount > 0 else "not_found"

    def update_server_status(self, server_id: str, status: str) -> dict[str, Any] | None:
        now = _now_iso()
        with self._connect() as conn:
            cur = conn.execute(
                "UPDATE servers SET status = ?, last_checked_at = ? WHERE id = ?",
                (status, now, server_id),
            )
            if cur.rowcount == 0:
                return None
            row = conn.execute("SELECT * FROM servers WHERE id = ?", (server_id,)).fetchone()
        return self._server_row(row)

    def mark_server_tested(self, server_id: str) -> dict[str, Any] | None:
        return self.update_server_status(server_id, "online")

    # --- Aplicações ---
    def _env_keys_for_app(self, conn: sqlite3.Connection, app_id: str) -> list[dict[str, str]]:
        rows = conn.execute(
            "SELECT key, kind FROM app_env_vars WHERE app_id = ? ORDER BY key",
            (app_id,),
        ).fetchall()
        return [{"key": row["key"], "kind": row["kind"]} for row in rows]

    def _app_row(self, conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
        env_items = self._env_keys_for_app(conn, row["id"])
        return {
            "id": row["id"],
            "name": row["name"],
            "repo_full_name": row["repo_full_name"],
            "branch": row["branch"],
            "cookbook_id": row["cookbook_id"],
            "server_id": row["server_id"],
            "port": row["port"],
            "healthcheck_path": row["healthcheck_path"],
            "active_tag": row["active_tag"],
            "status": row["status"],
            "env_keys": [item["key"] for item in env_items],
            "env_items": env_items,
            "created_at": row["created_at"],
        }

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
        webhook_token = secrets.token_urlsafe(32)
        now = _now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO apps (
                    id, name, repo_full_name, branch, cookbook_id, server_id,
                    port, healthcheck_path, webhook_token, active_tag, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'configured', ?)
                """,
                (
                    app_id,
                    name,
                    repo_full_name,
                    branch,
                    cookbook_id,
                    server_id,
                    port,
                    healthcheck_path,
                    webhook_token,
                    now,
                ),
            )
            conn.execute(
                "INSERT INTO logs (app_id, line, created_at) VALUES (?, ?, ?)",
                (app_id, f"[{now}] Aplicação '{name}' cadastrada.", now),
            )
            row = conn.execute("SELECT * FROM apps WHERE id = ?", (app_id,)).fetchone()
            return self._app_row(conn, row)

    def list_apps(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM apps ORDER BY created_at DESC").fetchall()
            return [self._app_row(conn, row) for row in rows]

    def get_app(self, app_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM apps WHERE id = ?", (app_id,)).fetchone()
            return self._app_row(conn, row) if row else None

    def verify_webhook_token(self, app_id: str, candidate: str) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT webhook_token FROM apps WHERE id = ?", (app_id,)).fetchone()
        if not row or not candidate:
            return False
        return hmac.compare_digest(row["webhook_token"], candidate)

    def rotate_webhook_token(self, app_id: str) -> str | None:
        new_token = secrets.token_urlsafe(32)
        with self._connect() as conn:
            cur = conn.execute(
                "UPDATE apps SET webhook_token = ? WHERE id = ?",
                (new_token, app_id),
            )
            if cur.rowcount == 0:
                return None
        return new_token

    def delete_app(self, app_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM apps WHERE id = ?", (app_id,))
            return cur.rowcount > 0

    def update_app_status(self, app_id: str, status: str, log_lines: list[str] | None = None):
        now = _now_iso()
        with self._connect() as conn:
            cur = conn.execute("UPDATE apps SET status = ? WHERE id = ?", (status, app_id))
            if cur.rowcount == 0:
                return None
            if log_lines:
                conn.executemany(
                    "INSERT INTO logs (app_id, line, created_at) VALUES (?, ?, ?)",
                    [(app_id, f"[{now}] {line}", now) for line in log_lines],
                )
            row = conn.execute("SELECT * FROM apps WHERE id = ?", (app_id,)).fetchone()
            return self._app_row(conn, row)

    def delete_env_var(self, app_id: str, key: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM apps WHERE id = ?", (app_id,)).fetchone()
            if row is None:
                return None
            conn.execute(
                "DELETE FROM app_env_vars WHERE app_id = ? AND key = ?",
                (app_id, key),
            )
            return self._app_row(conn, row)

    def update_env_vars(
        self,
        app_id: str,
        env_vars: dict[str, str],
        kinds: dict[str, str] | None = None,
    ) -> dict[str, Any] | None:
        now = _now_iso()
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM apps WHERE id = ?", (app_id,)).fetchone()
            if row is None:
                return None
            for key, value in env_vars.items():
                kind = (kinds or {}).get(key, "runtime")
                if kind not in ("runtime", "build"):
                    kind = "runtime"
                encrypted_val = encrypt_secret(value)
                conn.execute(
                    """
                    INSERT INTO app_env_vars (app_id, key, value, kind)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(app_id, key) DO UPDATE SET
                        value = excluded.value,
                        kind = excluded.kind
                    """,
                    (app_id, key, encrypted_val, kind),
                )
            conn.execute(
                "INSERT INTO logs (app_id, line, created_at) VALUES (?, ?, ?)",
                (
                    app_id,
                    f"[{now}] Variáveis de ambiente atualizadas ({len(env_vars)} chaves).",
                    now,
                ),
            )
            return self._app_row(conn, row)

    def get_runtime_env_vars(self, app_id: str) -> dict[str, str]:
        """Uso interno apenas: retorna chave/valor runtime para gravar .env na VPS."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT key, value FROM app_env_vars WHERE app_id = ? AND kind = 'runtime'",
                (app_id,),
            ).fetchall()
        return {row["key"]: decrypt_secret(row["value"]) for row in rows}

    # --- Deploys ---
    def create_deployment(
        self,
        *,
        app_id: str,
        image_tag: str,
        action: str = "deploy",
        status: str = "healthy",
        healthcheck_http: int = 200,
        log_lines: list[str] | None = None,
    ) -> dict[str, Any] | None:
        now = _now_iso()
        deploy_id = str(uuid4())
        with self._connect() as conn:
            app_row = conn.execute("SELECT * FROM apps WHERE id = ?", (app_id,)).fetchone()
            if app_row is None:
                return None
            conn.execute(
                """
                INSERT INTO deployments (
                    id, app_id, image_tag, action, status, healthcheck_http, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (deploy_id, app_id, image_tag, action, status, healthcheck_http, now),
            )
            if status == "healthy":
                conn.execute(
                    "UPDATE apps SET active_tag = ?, status = 'healthy' WHERE id = ?",
                    (image_tag, app_id),
                )
            else:
                conn.execute(
                    "UPDATE apps SET status = ? WHERE id = ?",
                    (status, app_id),
                )
            entries = (
                log_lines
                if log_lines is not None
                else [
                    f"[{now}] {action.upper()} registrado para tag '{image_tag}' ({status}).",
                ]
            )
            conn.executemany(
                "INSERT INTO logs (app_id, line, created_at) VALUES (?, ?, ?)",
                [(app_id, f"[{now}] {line}", now) for line in entries],
            )
            row = conn.execute("SELECT * FROM deployments WHERE id = ?", (deploy_id,)).fetchone()
        return dict(row)

    def list_deployments(self, app_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM deployments WHERE app_id = ? ORDER BY created_at DESC",
                (app_id,),
            ).fetchall()
        return [dict(row) for row in rows]

    def get_deployment(self, deploy_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM deployments WHERE id = ?", (deploy_id,)).fetchone()
        return dict(row) if row else None

    def get_logs(self, app_id: str, tail: int = 100) -> list[str]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT line FROM logs
                WHERE app_id = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (app_id, tail),
            ).fetchall()
        return [row["line"] for row in reversed(rows)]


store = SQLiteStore()
