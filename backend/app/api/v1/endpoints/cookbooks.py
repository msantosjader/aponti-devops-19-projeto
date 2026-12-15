from fastapi import APIRouter, HTTPException

from app.api.v1.schemas import (
    CookbookPreviewRequest,
    CookbookPreviewResponse,
    CookbookResponse,
)
from app.services.cookbooks import list_cookbooks, render_cookbook

router = APIRouter(prefix="/cookbooks", tags=["Cookbooks"])


@router.get("", response_model=list[CookbookResponse])
async def get_cookbooks():
    """Lista os cookbooks disponíveis por stack."""
    return list_cookbooks()


@router.post("/{cookbook_id}/preview", response_model=CookbookPreviewResponse)
async def preview_cookbook(cookbook_id: str, request: CookbookPreviewRequest):
    """Renderiza os arquivos de CI/CD de um cookbook para revisão antes do PR."""
    rendered = render_cookbook(
        cookbook_id,
        app_name=request.app_name,
        repo_full_name=request.repo_full_name,
        branch=request.branch,
        port=request.port,
        healthcheck_path=request.healthcheck_path,
        runtime_version=request.runtime_version,
        image_tag=request.image_tag,
    )
    if rendered is None:
        raise HTTPException(status_code=404, detail="Cookbook não encontrado.")
    return CookbookPreviewResponse(cookbook_id=cookbook_id, files=rendered)
