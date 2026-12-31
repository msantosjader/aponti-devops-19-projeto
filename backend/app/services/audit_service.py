from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.models import AuditLog


async def list_audit_logs(session: AsyncSession, *, limit: int) -> Sequence[AuditLog]:
    """Registros mais recentes primeiro."""
    query = select(AuditLog).order_by(AuditLog.timestamp.desc()).limit(limit)
    return (await session.scalars(query)).all()
