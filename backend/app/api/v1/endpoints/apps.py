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
from app.services.cookbooks import get_cookbook, render_cookbook
from app.services.ssh import (
    deploy_build_on_vps,
    fetch_container_logs,
    remove_container_on_vps,
    rollback_on_vps,
    stop_container_on_vps,
)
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


@router.post("/apps/{app_id}/stop", response_model=AppResponse)
async def stop_app(app_id: str):
    """Para o container da aplicação na VPS via SSH."""
    app = store.get_app(app_id)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    server = store.get_server_with_key(app["server_id"])
    if server is None:
        raise HTTPException(status_code=404, detail="Servidor destino não encontrado.")

    result = stop_container_on_vps(
        host=server["host"],
        port=server["port"],
        ssh_user=server["ssh_user"],
        ssh_key=server["ssh_key"],
        app_name=app["name"],
    )
    status = "stopped" if result["ok"] else "failed"
    updated = store.update_app_status(
        app_id,
        status,
        log_lines=[f"STOP -> {status}", *list(result["logs"])],
    )
    return updated


@router.delete("/apps/{app_id}", status_code=204)
async def delete_app(app_id: str):
    """Tenta remover o container na VPS e apaga a aplicação do banco local."""
    app = store.get_app(app_id)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    server = store.get_server_with_key(app["server_id"])
    if server is not None:
        remove_container_on_vps(
            host=server["host"],
            port=server["port"],
            ssh_user=server["ssh_user"],
            ssh_key=server["ssh_key"],
            app_name=app["name"],
        )
    store.delete_app(app_id)


@router.put("/apps/{app_id}/env", response_model=AppResponse)
async def update_app_env(app_id: str, request: AppEnvUpdate):
    """Atualiza as variáveis de ambiente (retorna apenas nomes e tipo, nunca valores)."""
    app = store.update_env_vars(app_id, request.env_vars, request.kinds)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    return app


@router.delete("/apps/{app_id}/env/{key}", response_model=AppResponse)
async def delete_app_env(app_id: str, key: str):
    """Remove uma variável de ambiente da aplicação."""
    app = store.delete_env_var(app_id, key)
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
    """Faz clone/pull do repositório na VPS via SSH, builda a imagem e sobe o container."""
    app = store.get_app(app_id)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    server = store.get_server_with_key(app["server_id"])
    if server is None:
        raise HTTPException(status_code=404, detail="Servidor destino não encontrado.")

    env_vars = store.get_runtime_env_vars(app_id)
    cookbook_files = (
        render_cookbook(
            app["cookbook_id"],
            app_name=app["name"],
            repo_full_name=app["repo_full_name"],
            branch=app["branch"],
            port=app["port"],
            healthcheck_path=app["healthcheck_path"],
        )
        or []
    )
    result = deploy_build_on_vps(
        host=server["host"],
        port=server["port"],
        ssh_user=server["ssh_user"],
        ssh_key=server["ssh_key"],
        app_name=app["name"],
        repo_full_name=app["repo_full_name"],
        branch=app["branch"],
        app_port=app["port"],
        env_vars=env_vars,
        image_tag=request.image_tag.strip() if request.image_tag else None,
        cookbook_files=cookbook_files,
        github_token=store.github_token,
    )
    ok = bool(result["ok"])
    deployment = store.create_deployment(
        app_id=app_id,
        image_tag=str(result["tag"]),
        action="deploy",
        status="healthy" if ok else "failed",
        healthcheck_http=200 if ok else 0,
        log_lines=list(result["logs"]),
    )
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
    """Reativa via SSH a tag de um deploy anterior já buildada na VPS."""
    target = store.get_deployment(deployment_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Deploy não encontrado.")
    app = store.get_app(target["app_id"])
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    server = store.get_server_with_key(app["server_id"])
    if server is None:
        raise HTTPException(status_code=404, detail="Servidor destino não encontrado.")

    result = rollback_on_vps(
        host=server["host"],
        port=server["port"],
        ssh_user=server["ssh_user"],
        ssh_key=server["ssh_key"],
        app_name=app["name"],
        app_port=app["port"],
        image_tag=target["image_tag"],
    )
    ok = bool(result["ok"])
    return store.create_deployment(
        app_id=target["app_id"],
        image_tag=target["image_tag"],
        action="rollback",
        status="healthy" if ok else "failed",
        healthcheck_http=200 if ok else 0,
        log_lines=list(result["logs"]),
    )


@router.get("/apps/{app_id}/logs", response_model=AppLogsResponse)
async def get_app_logs(
    app_id: str,
    tail: int = Query(default=100, ge=1, le=1000),
    source: str = Query(default="db", pattern="^(db|container)$"),
):
    app = store.get_app(app_id)
    if app is None:
        raise HTTPException(status_code=404, detail="Aplicação não encontrada.")
    if source == "container":
        server = store.get_server_with_key(app["server_id"])
        if server is None:
            raise HTTPException(status_code=404, detail="Servidor destino não encontrado.")
        _, lines = fetch_container_logs(
            host=server["host"],
            port=server["port"],
            ssh_user=server["ssh_user"],
            ssh_key=server["ssh_key"],
            app_name=app["name"],
            tail=tail,
        )
        return AppLogsResponse(app_id=app_id, lines=lines)
    return AppLogsResponse(app_id=app_id, lines=store.get_logs(app_id, tail=tail))
