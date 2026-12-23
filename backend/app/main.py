from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.endpoints.apps import router as apps_router
from app.api.v1.endpoints.audit import router as audit_router
from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.deployments import router as deployments_router
from app.api.v1.endpoints.github import router as github_router
from app.api.v1.endpoints.integrations import router as integrations_router
from app.api.v1.endpoints.job_titles import router as job_titles_router
from app.api.v1.endpoints.servers import router as servers_router
from app.api.v1.endpoints.users import router as users_router
from app.core.config import settings
from app.infrastructure.db.session import SessionLocal
from app.services.deploy_service import fail_interrupted
from app.services.user_service import ensure_initial_admin

logger = structlog.get_logger()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    async with SessionLocal() as session:
        if settings.admin_email and await ensure_initial_admin(
            session, name=settings.admin_name, email=settings.admin_email
        ):
            logger.info("initial_admin_created", email=settings.admin_email)
        if interrupted := await fail_interrupted(session):
            logger.warning("interrupted_deploys_closed", count=interrupted)
    yield


app = FastAPI(
    title="Aponti DevOps API",
    version="0.1.0",
    description="API da plataforma de deploy automatizado e gerenciamento de aplicações",
    lifespan=lifespan,
)

# Só o frontend da plataforma pode chamar a API pelo navegador. A sessão vai no
# cabeçalho Authorization, então cookies (allow_credentials) não são necessários.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url.rstrip("/")],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(job_titles_router, prefix="/api/v1")
app.include_router(integrations_router, prefix="/api/v1")
app.include_router(github_router, prefix="/api/v1")
app.include_router(servers_router, prefix="/api/v1")
app.include_router(apps_router, prefix="/api/v1")
app.include_router(deployments_router, prefix="/api/v1")
app.include_router(audit_router, prefix="/api/v1")


@app.exception_handler(RequestValidationError)
async def hide_rejected_values(_request: Request, exc: RequestValidationError) -> JSONResponse:
    """O 422 padrão do FastAPI repete o valor enviado, que pode ser um token ou chave SSH."""
    detail = [{key: error[key] for key in ("type", "loc", "msg")} for error in exc.errors()]
    return JSONResponse({"detail": detail}, status_code=422)


@app.get("/health", tags=["Infra"])
async def health_check():
    """Endpoint para health check (usado pelo Docker, CI e Load Balancers)."""
    return {"status": "ok"}
