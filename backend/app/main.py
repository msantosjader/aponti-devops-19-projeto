from fastapi import FastAPI

from app.api.v1.endpoints.provision import router as provision_router

app = FastAPI(
    title="Aponti DevOps Agent API",
    version="0.1.0",
    description="API para provisionamento de infraestrutura via agente de IA",
)

app.include_router(provision_router, prefix="/api/v1")


@app.get("/health", tags=["Infra"])
async def health_check():
    """Endpoint para health check (usado pelo Docker, CI e Load Balancers)."""
    return {"status": "ok"}
