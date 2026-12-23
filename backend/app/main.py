from fastapi import FastAPI

from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.users import router as users_router

app = FastAPI(
    title="Aponti DevOps API",
    version="0.1.0",
    description="API da plataforma de deploy automatizado e gerenciamento de aplicações",
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")


@app.get("/health", tags=["Infra"])
async def health_check():
    """Endpoint para health check (usado pelo Docker, CI e Load Balancers)."""
    return {"status": "ok"}
