from fastapi import APIRouter, Header, HTTPException

from app.api.v1.schemas import DeploymentResponse, DeployRequest
from app.services.store import store

router = APIRouter(prefix="/webhooks", tags=["Webhooks"])


@router.post("/deploy/{app_id}", response_model=DeploymentResponse, status_code=201)
async def webhook_deploy(
    app_id: str,
    request: DeployRequest,
    authorization: str | None = Header(default=None),
):
    """Acionado pelo GitHub Actions após push da imagem no GHCR."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token de webhook ausente.")

    candidate = authorization.removeprefix("Bearer ").strip()
    if not store.verify_webhook_token(app_id, candidate):
        raise HTTPException(status_code=401, detail="Token de webhook inválido.")

    deployment = store.create_deployment(app_id=app_id, image_tag=request.image_tag)
    if deployment is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return deployment
