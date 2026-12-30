from collections.abc import Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.db.models import AuditLog, JobTitle


class JobTitleNotFoundError(Exception):
    pass


class JobTitleNameTakenError(Exception):
    pass


class JobTitleInUseError(Exception):
    pass


async def list_job_titles(session: AsyncSession) -> Sequence[JobTitle]:
    return (await session.scalars(select(JobTitle).order_by(JobTitle.name))).all()


async def get_job_title(session: AsyncSession, job_title_id: str) -> JobTitle:
    job_title = await session.get(JobTitle, job_title_id)
    if job_title is None:
        raise JobTitleNotFoundError
    return job_title


async def create_job_title(
    session: AsyncSession, *, name: str, description: str, actor: str
) -> JobTitle:
    job_title = JobTitle(name=name, description=description)
    session.add(job_title)
    session.add(AuditLog(actor=actor, action="job_title_create", target=name))
    await _commit(session, on_conflict=JobTitleNameTakenError)
    return job_title


async def update_job_title(
    session: AsyncSession, job_title_id: str, changes: dict[str, Any], *, actor: str
) -> JobTitle:
    job_title = await get_job_title(session, job_title_id)
    previous_name = job_title.name
    for field, value in changes.items():
        setattr(job_title, field, value)
    if session.is_modified(job_title):
        session.add(
            AuditLog(
                actor=actor,
                action="job_title_update",
                target=previous_name,
                details=f"Campos alterados: {', '.join(changes)}",
            )
        )
        await _commit(session, on_conflict=JobTitleNameTakenError)
    return job_title


async def delete_job_title(session: AsyncSession, job_title_id: str, *, actor: str) -> None:
    job_title = await get_job_title(session, job_title_id)
    await session.delete(job_title)
    session.add(AuditLog(actor=actor, action="job_title_delete", target=job_title.name))
    await _commit(session, on_conflict=JobTitleInUseError)


async def _commit(session: AsyncSession, *, on_conflict: type[Exception]) -> None:
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise on_conflict from exc
