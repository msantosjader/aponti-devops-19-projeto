from fastapi import FastAPI

app = FastAPI(
    title="Aponti DevOps API",
    version="0.1.0",
    description="API da plataforma de deploy automatizado e gerenciamento de aplicações",
)


@app.get("/health", tags=["Infra"])
async def health_check():
    """Endpoint para health check (usado pelo Docker, CI e Load Balancers)."""
    return {"status": "ok"}
