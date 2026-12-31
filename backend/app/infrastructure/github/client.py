import asyncio
from dataclasses import dataclass
from typing import Any, Self

import httpx

API_URL = "https://api.github.com"
TIMEOUT_SECONDS = 15
MAX_PARALLEL_REQUESTS = 10


class GitHubError(Exception):
    """GitHub fora do ar, lento ou recusando o pedido (ex.: limite de uso)."""


class GitHubTokenRejectedError(GitHubError):
    """Token inválido, expirado ou revogado."""


class GitHubNotFoundError(GitHubError):
    """Recurso inexistente ou invisível para o token."""


@dataclass(frozen=True)
class Repository:
    full_name: str
    default_branch: str
    branches: list[str]


@dataclass(frozen=True)
class Commit:
    sha: str
    message: str  # só a primeira linha


@dataclass(frozen=True)
class Check:
    """Uma verificação de CI de um commit."""

    name: str
    conclusion: str | None  # None enquanto está em andamento


def build_transport() -> httpx.AsyncBaseTransport | None:
    """Ponto de troca nos testes; None usa a rede."""
    return None


class GitHubClient:
    """Uso: `async with GitHubClient(token) as github: ...`"""

    def __init__(self, token: str) -> None:
        self._http = httpx.AsyncClient(
            base_url=API_URL,
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
            },
            timeout=TIMEOUT_SECONDS,
            transport=build_transport(),
        )
        self._slots = asyncio.Semaphore(MAX_PARALLEL_REQUESTS)

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_: object) -> None:
        await self._http.aclose()

    async def get_token_scopes(self) -> list[str]:
        """Valida o token e devolve os escopos dele."""
        response = await self._get("/user")
        header = response.headers.get("X-OAuth-Scopes", "")
        return [scope.strip() for scope in header.split(",") if scope.strip()]

    async def get_account_login(self, name: str) -> str:
        """Grafia oficial de uma organização ou conta pessoal."""
        return (await self._get(f"/users/{name}")).json()["login"]

    async def list_repositories(self, owner: str) -> list[Repository]:
        """Repositórios ativos do dono, em ordem alfabética, com as branches."""
        try:
            found = await self._get_all(f"/orgs/{owner}/repos")
        except GitHubNotFoundError:
            # Não é organização: a conta pessoal só mostra os privados por esta rota.
            found = await self._get_all("/user/repos", affiliation="owner")

        active = [
            repo
            for repo in found
            if not repo["archived"] and repo["owner"]["login"].lower() == owner.lower()
        ]
        active.sort(key=lambda repo: repo["full_name"].lower())
        return list(await asyncio.gather(*(self._with_branches(repo) for repo in active)))

    async def get_last_commit(self, repo_full_name: str, branch: str) -> Commit:
        body = (await self._get(f"/repos/{repo_full_name}/commits/{branch}")).json()
        return Commit(sha=body["sha"], message=body["commit"]["message"].partition("\n")[0])

    async def list_checks(self, repo_full_name: str, sha: str) -> list[Check]:
        """Verificações do GitHub Actions e de serviços que usam os "statuses" do commit."""
        path = f"/repos/{repo_full_name}/commits/{sha}"
        runs, statuses = await asyncio.gather(
            self._get_all(f"{path}/check-runs", key="check_runs"),
            self._get_all(f"{path}/status", key="statuses"),
        )
        return [
            Check(run["name"], run["conclusion"] if run["status"] == "completed" else None)
            for run in runs
        ] + [
            Check(item["context"], None if item["state"] == "pending" else item["state"])
            for item in statuses
        ]

    async def _with_branches(self, repo: dict[str, Any]) -> Repository:
        branches = await self._get_all(f"/repos/{repo['full_name']}/branches")
        return Repository(
            full_name=repo["full_name"],
            default_branch=repo["default_branch"],
            branches=[branch["name"] for branch in branches],
        )

    async def _get_all(
        self, path: str, *, key: str | None = None, **params: str
    ) -> list[dict[str, Any]]:
        """Junta todas as páginas. `key` é o campo da lista, quando a resposta é um objeto."""
        response = await self._get(path, per_page="100", **params)
        items = _items(response, key)
        while next_page := response.links.get("next"):
            response = await self._get(next_page["url"])
            items += _items(response, key)
        return items

    async def _get(self, url: str, **params: str) -> httpx.Response:
        try:
            async with self._slots:
                response = await self._http.get(url, params=params or None)
        except httpx.HTTPError as exc:
            raise GitHubError("Não foi possível falar com o GitHub.") from exc

        match response.status_code:
            case 200:
                return response
            case 401:
                raise GitHubTokenRejectedError("O GitHub recusou o token.")
            case 404 | 422:  # 422: a branch pedida não existe
                raise GitHubNotFoundError("Não encontrado no GitHub.")
            case status:
                raise GitHubError(f"O GitHub respondeu com erro (HTTP {status}).")


def _items(response: httpx.Response, key: str | None) -> list[dict[str, Any]]:
    body = response.json()
    return body if key is None else body[key]
