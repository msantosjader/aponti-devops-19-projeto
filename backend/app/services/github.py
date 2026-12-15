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


def _get_file_text(token: str, owner: str, repo: str, path: str, branch: str) -> str | None:
    safe_owner = quote(owner, safe="")
    safe_repo = quote(repo, safe="")
    safe_path = quote(path, safe="/")
    safe_branch = quote(branch, safe="/")
    try:
        data = _request(
            "GET",
            f"/repos/{safe_owner}/{safe_repo}/contents/{safe_path}?ref={safe_branch}",
            token,
        )
    except GitHubError as exc:
        if exc.status_code == 404:
            return None
        raise
    if not isinstance(data, dict) or "content" not in data:
        return None
    raw_b64 = data["content"].replace("\n", "")
    return base64.b64decode(raw_b64).decode("utf-8", errors="replace")


def _parse_env_keys(raw: str) -> list[str]:
    """Extrai apenas nomes de variáveis de um .env.example (nunca os valores)."""
    keys: list[str] = []
    seen: set[str] = set()
    for line in raw.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("export "):
            stripped = stripped.removeprefix("export ").strip()
        if "=" not in stripped:
            continue
        key = stripped.split("=", 1)[0].strip()
        if key and key.replace("_", "").isalnum() and key not in seen:
            seen.add(key)
            keys.append(key)
    return keys


def _detect_stack_in_dir(
    token: str,
    owner: str,
    repo: str,
    branch: str,
    prefix: str,
    names: set[str],
) -> tuple[str | None, str | None, list[str]]:
    """Detecta stack em um diretório (raiz ou subpasta de monorepo)."""
    rel = f"{prefix}/" if prefix else ""
    warnings: list[str] = []

    if "package.json" in names:
        raw = _get_file_text(token, owner, repo, f"{rel}package.json", branch)
        if raw:
            try:
                pkg = json.loads(raw)
            except json.JSONDecodeError:
                pkg = {}
            deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
            scripts = pkg.get("scripts", {})
            if "test" not in scripts:
                warnings.append(f"Nenhum script 'test' em {rel}package.json.")
            if "next" in deps:
                return "Next.js (Node.js)", "nextjs", warnings
            if "vite" in deps or "react" in deps:
                return "React / Vite (Node.js)", "react-vite", warnings
            if "@nestjs/core" in deps:
                return (
                    "Node.js / NestJS",
                    None,
                    [
                        *warnings,
                        "Cookbook 'node-nestjs' ainda não existe no catálogo.",
                    ],
                )
            if "astro" in deps:
                return "Astro (Node.js)", None, warnings
            if "express" in deps:
                return "Node.js / Express", None, warnings
            return "Node.js", None, warnings

    if "pyproject.toml" in names or "requirements.txt" in names:
        pyproject_raw = (
            _get_file_text(token, owner, repo, f"{rel}pyproject.toml", branch)
            if "pyproject.toml" in names
            else ""
        )
        requirements_raw = (
            _get_file_text(token, owner, repo, f"{rel}requirements.txt", branch)
            if "requirements.txt" in names
            else ""
        )
        combined = f"{pyproject_raw or ''}\n{requirements_raw or ''}".lower()
        if "fastapi" in combined:
            return "Python / FastAPI", "fastapi-python", warnings
        if "django" in combined:
            return "Python / Django", "django", warnings
        if "flask" in combined:
            return "Python / Flask", None, warnings
        return "Python", None, warnings

    if "pom.xml" in names or "build.gradle" in names:
        return "Java (Maven/Gradle)", None, ["Cookbook 'java-spring' ainda não existe no catálogo."]
    if "go.mod" in names:
        return "Go", None, warnings
    if "composer.json" in names or "wp-config.php" in names or "wp-content" in names:
        return "PHP / WordPress", None, warnings
    if "index.html" in names and not prefix:
        return "HTML estático", "react-vite", warnings

    return None, None, []


def analyze_repo(token: str, owner: str, repo: str, branch: str) -> dict[str, Any]:
    """Inspeciona manifestos da raiz e subpastas comuns (sem IA) e sugere cookbook."""
    safe_owner = quote(owner, safe="")
    safe_repo = quote(repo, safe="")
    safe_branch = quote(branch, safe="/")

    try:
        entries = _request(
            "GET",
            f"/repos/{safe_owner}/{safe_repo}/contents/?ref={safe_branch}",
            token,
        )
    except GitHubError as exc:
        if exc.status_code == 404:
            entries = []
        else:
            raise

    root_files = {item["name"] for item in entries if isinstance(item, dict) and "name" in item}
    root_dirs = [
        item["name"]
        for item in entries
        if isinstance(item, dict) and item.get("type") == "dir" and "name" in item
    ]

    existing_infra: list[str] = []
    for candidate in ("Dockerfile", ".dockerignore", "docker-compose.yml", "nginx.conf"):
        if candidate in root_files:
            existing_infra.append(candidate)

    workflow_text = _get_file_text(token, owner, repo, ".github/workflows/deploy.yml", branch)
    if workflow_text is not None:
        existing_infra.append(".github/workflows/deploy.yml")

    detected_stack, suggested_cookbook, warnings = _detect_stack_in_dir(
        token, owner, repo, branch, "", root_files
    )

    # Se não achou na raiz (comum em monorepos ou apps com docker-compose), olha 1º nível.
    found_parts: list[str] = []
    if detected_stack is None:
        skip = {
            ".git",
            ".github",
            "docs",
            "scripts",
            "tests",
            "testes",
            "testes-e2e",
            "e2e",
            "cypress",
            "playwright",
            "infra",
            "nginx",
        }
        candidates = [d for d in root_dirs if d not in skip and not d.startswith(".")][:6]
        for sub in candidates:
            sub_safe = quote(sub, safe="")
            try:
                sub_entries = _request(
                    "GET",
                    f"/repos/{safe_owner}/{safe_repo}/contents/{sub_safe}?ref={safe_branch}",
                    token,
                )
            except GitHubError:
                continue
            sub_names = {
                item["name"] for item in sub_entries if isinstance(item, dict) and "name" in item
            }
            sub_stack, sub_cb, sub_warnings = _detect_stack_in_dir(
                token, owner, repo, branch, sub, sub_names
            )
            if sub_stack:
                found_parts.append(f"{sub}/: {sub_stack}")
                if suggested_cookbook is None and sub_cb:
                    suggested_cookbook = sub_cb
                warnings.extend(sub_warnings)

        if found_parts:
            detected_stack = "Monorepo (" + " + ".join(found_parts) + ")"
        elif "docker-compose.yml" in root_files:
            detected_stack = "Docker Compose (manifesto na raiz sem app detectado)"
        else:
            detected_stack = "Desconhecida"

    # Se não houve match hardcoded, tenta casar com cookbooks customizados do catálogo.
    if suggested_cookbook is None and detected_stack != "Desconhecida":
        from app.services.cookbooks import list_cookbooks

        stack_norm = detected_stack.strip().lower()
        for cb in list_cookbooks():
            if cb.get("stack", "").strip().lower() == stack_norm:
                suggested_cookbook = cb["id"]
                break

    if existing_infra:
        joined = ", ".join(existing_infra)
        warnings.append(f"Arquivos já existentes serão atualizados no PR: {joined}.")

    # Lê apenas arquivos de exemplo (.env.example / .env.sample), nunca .env real.
    suggested_env_keys: list[str] = []
    for env_candidate in (".env.example", ".env.sample", "env.example"):
        if env_candidate in root_files:
            raw_env = _get_file_text(token, owner, repo, env_candidate, branch)
            if raw_env:
                for key in _parse_env_keys(raw_env):
                    if key not in suggested_env_keys:
                        suggested_env_keys.append(key)

    return {
        "repo_full_name": f"{owner}/{repo}",
        "branch": branch,
        "detected_stack": detected_stack,
        "suggested_cookbook": suggested_cookbook,
        "existing_files": existing_infra,
        "suggested_env_keys": suggested_env_keys,
        "warnings": warnings,
    }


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
