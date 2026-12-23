from typing import Annotated

from fastapi import APIRouter, Query

from app.api.v1.deps import CurrentUserDep, SessionDep
from app.api.v1.schemas import AuditLogResponse
from app.services import audit_service

router = APIRouter(prefix="/audit-logs", tags=["Auditoria"])


@router.get("", response_model=list[AuditLogResponse])
async def list_audit_logs(
    session: SessionDep,
    _user: CurrentUserDep,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
):
    """Quem fez o quê, do mais recente para o mais antigo."""
    return await audit_service.list_audit_logs(session, limit=limit)
