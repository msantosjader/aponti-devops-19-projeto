from fastapi import APIRouter

from app.api.v1.schemas import ProvisionRequest, ProvisionResponse

router = APIRouter()


@router.post("/provision", response_model=ProvisionResponse)
async def provision_infrastructure(request: ProvisionRequest):
    """Mock inicial. Posteriormente chamará o Bedrock e o Terraform."""
    return ProvisionResponse(
        status="success",
        message=f"Plano gerado para: {request.prompt[:50]}...",
        plan={"provider": request.provider, "resources": ["vm-1"]},
    )
