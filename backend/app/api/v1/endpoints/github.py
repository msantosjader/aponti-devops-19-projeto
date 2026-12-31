from fastapi import APIRouter, HTTPException, status

from app.api.v1.deps import DeveloperDep, SessionDep
from app.api.v1.schemas import GitHubRepoResponse
from app.infrastructure.github.client import GitHubError, GitHubTokenRejectedError
from app.services import github_service

router = APIRouter(prefix="/github", tags=["GitHub"])


@router.get("/repos")
async def list_github_repos(session: SessionDep, _user: DeveloperDep) -> list[GitHubRepoResponse]:
    """Repositórios ativos da organização configurada, com as branches."""
    try:
        repositories = await github_service.list_repositories(session)
    except github_service.IntegrationNotConfiguredError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Integração com o GitHub não configurada. Fale com um admin."
        ) from None
    except GitHubTokenRejectedError:
        # Não repassa o 401: o frontend entenderia que a sessão do usuário expirou.
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "O GitHub recusou o token da plataforma. Peça a um admin para atualizá-lo.",
        ) from None
    except GitHubError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from None
    return [
        GitHubRepoResponse(
            full_name=repository.full_name,
            default_branch=repository.default_branch,
            branches=repository.branches,
            suggested_image=f"ghcr.io/{repository.full_name.lower()}",
        )
        for repository in repositories
    ]
