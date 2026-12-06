from pydantic import BaseModel, Field


class ProvisionRequest(BaseModel):
    prompt: str = Field(
        ...,
        min_length=10,
        max_length=2000,
        description="Descrição da infraestrutura em linguagem natural",
    )
    provider: str = Field(
        default="vps",
        pattern="^(vps|aws)$",
        description="Provedor de destino: 'vps' (própria) ou 'aws'",
    )


class ProvisionResponse(BaseModel):
    status: str
    message: str
    plan: dict | None = None
