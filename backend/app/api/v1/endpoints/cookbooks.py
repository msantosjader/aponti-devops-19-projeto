from fastapi import APIRouter, HTTPException

from app.api.v1.schemas import (
    CookbookCreateRequest,
    CookbookPreviewRequest,
    CookbookPreviewResponse,
    CookbookResponse,
)
from app.services.cookbooks import create_cookbook, list_cookbooks, render_cookbook

router = APIRouter(prefix="/cookbooks", tags=["Cookbooks"])


@router.get("", response_model=list[CookbookResponse])
async def get_cookbooks():
    """Lista os cookbooks disponíveis por stack."""
    return list_cookbooks()


@router.post("", response_model=CookbookResponse, status_code=201)
async def add_cookbook(request: CookbookCreateRequest):
    """Cria um novo cookbook direto pela interface do Trilho."""
    try:
        return create_cookbook(
            cookbook_id=request.id,
            name=request.name,
            stack=request.stack,
            description=request.description,
            default_port=request.default_port,
            default_healthcheck_path=request.default_healthcheck_path,
            default_runtime_version=request.default_runtime_version,
            files=[item.model_dump() for item in request.files],
        )
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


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
