import base64
import http.client
import json
from typing import Any
from urllib.parse import quote


class GitHubError(Exception):
    """Erro ao chamar a API REST do GitHub."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _request(
    method: str,
    path: str,
    token: str,
    payload: dict[str, Any] | None = None,
) -> Any:
    """Faz requisição HTTPS exclusivamente para api.github.com (evita SSRF)."""
    conn = http.client.HTTPSConnection("api.github.com", timeout=15)
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "trilho-mvp",
    }
    body: str | None = None
    if payload is not None:
        body = json.dumps(payload)
        headers["Content-Type"] = "application/json"

    try:
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        raw = response.read().decode("utf-8", errors="replace")
    except OSError as exc:
        raise GitHubError(502, f"Falha de rede ao acessar api.github.com: {exc}") from exc
    finally:
        conn.close()

    data: Any = None
    if raw:
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            data = {"message": raw}

    if response.status >= 400:
        msg = data.get("message") if isinstance(data, dict) else f"Erro HTTP {response.status}"
        raise GitHubError(response.status, str(msg))

    return data


def get_user(token: str) -> dict[str, Any]:
    return _request("GET", "/user", token)


def list_repos(token: str) -> list[dict[str, Any]]:
    data = _request("GET", "/user/repos?sort=updated&per_page=50", token)
    return [
        {
            "full_name": repo["full_name"],
            "default_branch": repo.get("default_branch", "main"),
            "private": bool(repo.get("private", False)),
        }
        for repo in data
    ]


def list_branches(token: str, owner: str, repo: str) -> list[str]:
    safe_owner = quote(owner, safe="")
    safe_repo = quote(repo, safe="")
    data = _request("GET", f"/repos/{safe_owner}/{safe_repo}/branches?per_page=50", token)
    return [item["name"] for item in data]


def prepare_repo_pr(
    token: str,
    *,
    owner: str,
    repo: str,
    base_branch: str,
    head_branch: str,
    files: list[dict[str, str]],
    title: str,
    body: str,
) -> dict[str, Any]:
    """Cria branch, envia os arquivos do cookbook e abre o PR no GitHub."""
    safe_owner = quote(owner, safe="")
    safe_repo = quote(repo, safe="")
    safe_base = quote(base_branch, safe="/")
    safe_head = quote(head_branch, safe="/")

    base_ref = _request("GET", f"/repos/{safe_owner}/{safe_repo}/git/ref/heads/{safe_base}", token)
    base_sha = base_ref["object"]["sha"]

    try:
        _request(
            "POST",
            f"/repos/{safe_owner}/{safe_repo}/git/refs",
            token,
            payload={"ref": f"refs/heads/{head_branch}", "sha": base_sha},
        )
    except GitHubError as exc:
        # 422 indica que a branch já existe; seguimos atualizando os arquivos nela.
        if exc.status_code != 422:
            raise

    for file_def in files:
        file_path = quote(file_def["output"], safe="/")
        existing_sha: str | None = None
        try:
            existing = _request(
                "GET",
                f"/repos/{safe_owner}/{safe_repo}/contents/{file_path}?ref={safe_head}",
                token,
            )
            if isinstance(existing, dict):
                existing_sha = existing.get("sha")
        except GitHubError as exc:
            if exc.status_code != 404:
                raise

        encoded = base64.b64encode(file_def["content"].encode("utf-8")).decode("ascii")
        commit_payload: dict[str, Any] = {
            "message": f"chore(trilho): adiciona {file_def['output']}",
            "content": encoded,
            "branch": head_branch,
        }
        if existing_sha:
            commit_payload["sha"] = existing_sha

        _request(
            "PUT",
            f"/repos/{safe_owner}/{safe_repo}/contents/{file_path}",
            token,
            payload=commit_payload,
        )

    pr = _request(
        "POST",
        f"/repos/{safe_owner}/{safe_repo}/pulls",
        token,
        payload={
            "title": title,
            "body": body,
            "head": head_branch,
            "base": base_branch,
        },
    )
    return {
        "number": pr["number"],
        "url": pr["html_url"],
        "branch": head_branch,
    }
