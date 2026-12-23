from fastapi import APIRouter, HTTPException, status

from app.api.v1.deps import AdminDep, SessionDep
from app.api.v1.schemas import GitHubIntegrationResponse, GitHubIntegrationUpdate
from app.infrastructure.github.client import GitHubError
from app.services import github_service

router = APIRouter(prefix="/integrations", tags=["Integrações"])


@router.get("/github", response_model=GitHubIntegrationResponse)
async def get_github_integration(session: SessionDep, _admin: AdminDep):
    """Situação da integração. O token só aparece mascarado."""
    return await github_service.get_integration(session) or GitHubIntegrationResponse()


@router.put("/github", response_model=GitHubIntegrationResponse)
async def save_github_integration(
    request: GitHubIntegrationUpdate, session: SessionDep, admin: AdminDep
):
    """Valida o token no GitHub e o grava cifrado."""
    try:
        return await github_service.save_integration(
            session,
            organization=request.organization,
            token=request.token.get_secret_value(),
            actor=admin.email,
        )
    except github_service.InvalidIntegrationError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from None
    except GitHubError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from None
