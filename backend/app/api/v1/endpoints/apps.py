from fastapi import APIRouter, HTTPException, Query

from app.api.v1.schemas import (
    AppCreate,
    AppEnvUpdate,
    AppLogsResponse,
    AppResponse,
    DeploymentResponse,
    DeployRequest,
    WebhookTokenResponse,
)
from app.services.cookbooks import get_cookbook
from app.services.store import store

router = APIRouter(tags=["Aplicações"])


@router.get("/apps", response_model=list[AppResponse])
async def list_apps():
    """Lista todas as aplicações cadastradas."""
    return store.list_apps()


@router.post("/apps", response_model=AppResponse, status_code=201)
async def create_app(request: AppCreate):
    """Cadastra uma aplicação vinculada a um cookbook e uma VPS."""
    cookbook = get_cookbook(request.cookbook_id)
    if cookbook is None:
        raise HTTPException(status_code=404, detail="Cookbook não encontrado.")
    if store.get_server(request.server_id) is None:
        raise HTTPException(status_code=404, detail="Servidor não encontrado.")

    return store.create_app(
        name=request.name,
        repo_full_name=request.repo_full_name,
        branch=request.branch,
        cookbook_id=request.cookbook_id,
        server_id=request.server_id,
        port=request.port or cookbook["default_port"],
        healthcheck_path=request.healthcheck_path or cookbook["default_healthcheck_path"],
    )


@router.get("/apps/{app_id}", response_model=AppResponse)
async def get_app(app_id: str):
    app = store.get_app(app_id)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return app


@router.put("/apps/{app_id}/env", response_model=AppResponse)
async def update_app_env(app_id: str, request: AppEnvUpdate):
    """Atualiza as variáveis de ambiente (retorna apenas nomes e tipo, nunca valores)."""
    app = store.update_env_vars(app_id, request.env_vars, request.kinds)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return app


@router.post("/apps/{app_id}/webhook-token/rotate", response_model=WebhookTokenResponse)
async def rotate_webhook_token(app_id: str):
    """Gera um novo token de webhook para configurar no GitHub Actions."""
    token = store.rotate_webhook_token(app_id)
    if token is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return WebhookTokenResponse(app_id=app_id, webhook_token=token)


@router.post("/apps/{app_id}/deploy", response_model=DeploymentResponse, status_code=201)
async def trigger_deploy(app_id: str, request: DeployRequest):
    """Dispara um deploy de imagem do GHCR (execução simulada no MVP inicial)."""
    deployment = store.create_deployment(app_id=app_id, image_tag=request.image_tag)
    if deployment is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return deployment


@router.get("/apps/{app_id}/deployments", response_model=list[DeploymentResponse])
async def list_deployments(app_id: str):
    if store.get_app(app_id) is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return store.list_deployments(app_id)


@router.post(
    "/deployments/{deployment_id}/rollback",
    response_model=DeploymentResponse,
    status_code=201,
)
async def rollback_deployment(deployment_id: str):
    """Reativa a tag de um deploy anterior."""
    target = store.get_deployment(deployment_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Deploy não encontrado.")
    result = store.create_deployment(
        app_id=target["app_id"],
        image_tag=target["image_tag"],
        action="rollback",
    )
    return result


@router.get("/apps/{app_id}/logs", response_model=AppLogsResponse)
async def get_app_logs(app_id: str, tail: int = Query(default=100, ge=1, le=1000)):
    if store.get_app(app_id) is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return AppLogsResponse(app_id=app_id, lines=store.get_logs(app_id, tail=tail))
