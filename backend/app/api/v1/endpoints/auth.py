from fastapi import APIRouter, BackgroundTasks, HTTPException, status

from app.api.v1.deps import SessionDep
from app.api.v1.schemas import (
    AuthUserResponse,
    MagicLinkRequest,
    MessageResponse,
    SessionResponse,
    VerifyRequest,
)
from app.core.config import settings
from app.infrastructure.mail.smtp import send_magic_link
from app.infrastructure.security.jwt import create_access_token
from app.services.auth_service import (
    InvalidMagicLinkError,
    create_magic_token,
    log_in_with_magic_token,
)

router = APIRouter(prefix="/auth", tags=["Autenticação"])


@router.post("/magic-link")
async def request_magic_link(
    request: MagicLinkRequest, session: SessionDep, background_tasks: BackgroundTasks
) -> MessageResponse:
    """Envia o link de acesso. A resposta é igual para e-mails cadastrados ou não."""
    token = await create_magic_token(session, request.email)
    if token is not None:
        link = f"{settings.frontend_url.rstrip('/')}/auth/verify?token={token}"
        background_tasks.add_task(send_magic_link, request.email, link)
    return MessageResponse(
        message="Se o e-mail tiver acesso, você receberá um link válido por 15 minutos."
    )


@router.post("/verify")
async def verify_magic_link(request: VerifyRequest, session: SessionDep) -> SessionResponse:
    """Troca o token do link por um JWT."""
    try:
        user = await log_in_with_magic_token(session, request.token)
    except InvalidMagicLinkError:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Link inválido, expirado ou já utilizado."
        ) from None
    return SessionResponse(
        access_token=create_access_token(user.email, user.role),
        user=AuthUserResponse.model_validate(user),
    )
