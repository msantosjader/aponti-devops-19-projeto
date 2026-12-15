from fastapi import APIRouter, HTTPException, Query

from app.api.v1.schemas import (
    GitHubConnectRequest,
    GitHubRepoResponse,
    GitHubStatusResponse,
    PrepareRepoResponse,
    RepoAnalysisResponse,
)
from app.services import github
from app.services.cookbooks import render_cookbook
from app.services.store import store

router = APIRouter(tags=["GitHub"])


def _require_token() -> str:
    if not store.github_token:
        raise HTTPException(
            status_code=400,
            detail="Conecte um token do GitHub na aba GitHub antes de continuar.",
        )
    return store.github_token


@router.get("/github/status", response_model=GitHubStatusResponse)
async def github_status():
    """Retorna se existe um token do GitHub conectado (sem expor o token)."""
    return store.get_github_status()


@router.post("/github/connect", response_model=GitHubStatusResponse)
async def github_connect(request: GitHubConnectRequest):
    """Valida um Fine-grained PAT na API do GitHub e salva apenas em memória."""
    try:
        user = github.get_user(request.token.strip())
    except github.GitHubError as exc:
        raise HTTPException(status_code=401, detail=f"Token inválido: {exc.message}") from exc
    return store.set_github_connection(request.token.strip(), user["login"])


@router.delete("/github/disconnect", response_model=GitHubStatusResponse)
async def github_disconnect():
    """Remove o token do GitHub da sessão em memória."""
    return store.clear_github_connection()


@router.get("/github/repos", response_model=list[GitHubRepoResponse])
async def github_repos():
    """Lista os repositórios acessíveis pelo token conectado."""
    token = _require_token()
    try:
        return github.list_repos(token)
    except github.GitHubError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/github/repos/{owner}/{repo}/branches", response_model=list[str])
async def github_branches(owner: str, repo: str):
    """Lista as branches de um repositório acessível pelo token."""
    token = _require_token()
    try:
        return github.list_branches(token, owner, repo)
    except github.GitHubError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get(
    "/github/repos/{owner}/{repo}/analyze",
    response_model=RepoAnalysisResponse,
)
async def github_analyze_repo(
    owner: str,
    repo: str,
    branch: str = Query(default="main", min_length=1, max_length=100),
):
    """Analisa manifestos do repositório (sem IA) e sugere cookbook e alertas."""
    token = _require_token()
    try:
        return github.analyze_repo(token, owner, repo, branch)
    except github.GitHubError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/apps/{app_id}/prepare-repo", response_model=PrepareRepoResponse, status_code=201)
async def prepare_app_repo(app_id: str):
    """Renderiza o cookbook da aplicação e abre um PR no repositório GitHub."""
    token = _require_token()
    app = store.get_app(app_id)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")

    files = render_cookbook(
        app["cookbook_id"],
        app_name=app["name"],
        repo_full_name=app["repo_full_name"],
        branch=app["branch"],
        port=app["port"],
        healthcheck_path=app["healthcheck_path"],
    )
    if files is None:
        raise HTTPException(status_code=404, detail="Cookbook não encontrado.")

    owner, repo = app["repo_full_name"].split("/", 1)
    head_branch = f"chore/trilho-{app['name']}"
    try:
        pr = github.prepare_repo_pr(
            token,
            owner=owner,
            repo=repo,
            base_branch=app["branch"],
            head_branch=head_branch,
            files=files,
            title=f"chore(trilho): adiciona esteira CI/CD ({app['cookbook_id']})",
            body=(
                "Arquivos gerados pelo Trilho a partir do cookbook "
                f"`{app['cookbook_id']}`:\n\n"
                + "\n".join(f"- `{item['output']}` — {item['purpose']}" for item in files)
            ),
        )
    except github.GitHubError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return PrepareRepoResponse(
        app_id=app_id,
        pr_number=pr["number"],
        pr_url=pr["url"],
        branch=pr["branch"],
        files_count=len(files),
    )
