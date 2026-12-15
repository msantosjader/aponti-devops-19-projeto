from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.endpoints.apps import router as apps_router
from app.api.v1.endpoints.cookbooks import router as cookbooks_router
from app.api.v1.endpoints.github import router as github_router
from app.api.v1.endpoints.servers import router as servers_router
from app.api.v1.endpoints.webhooks import router as webhooks_router
from app.core.config import settings

app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    description=(
        "API do Trilho: gestão de VPS, cookbooks de CI/CD por stack, "
        "deploy via GHCR, logs e rollback."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(servers_router, prefix="/api/v1")
app.include_router(cookbooks_router, prefix="/api/v1")
app.include_router(apps_router, prefix="/api/v1")
app.include_router(github_router, prefix="/api/v1")
app.include_router(webhooks_router, prefix="/api/v1")


@app.get("/health", tags=["Infra"])
async def health_check():
    """Endpoint de saúde usado por Docker, CI e balanceadores."""
    return {"status": "ok"}
