from fastapi import APIRouter, HTTPException, status

from app.api.v1.deps import AdminDep, SessionDep
from app.api.v1.schemas import JobTitleCreate, JobTitleResponse, JobTitleUpdate
from app.services import job_title_service

router = APIRouter(prefix="/job-titles", tags=["Cargos"])


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "Cargo não encontrado.")


def _name_taken() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "Já existe um cargo com este nome.")


@router.get("", response_model=list[JobTitleResponse])
async def list_job_titles(session: SessionDep, _admin: AdminDep):
    return await job_title_service.list_job_titles(session)


@router.post("", response_model=JobTitleResponse, status_code=status.HTTP_201_CREATED)
async def create_job_title(request: JobTitleCreate, session: SessionDep, admin: AdminDep):
    try:
        return await job_title_service.create_job_title(
            session, name=request.name, description=request.description, actor=admin.email
        )
    except job_title_service.JobTitleNameTakenError:
        raise _name_taken() from None


@router.patch("/{job_title_id}", response_model=JobTitleResponse)
async def update_job_title(
    job_title_id: str, request: JobTitleUpdate, session: SessionDep, admin: AdminDep
):
    try:
        return await job_title_service.update_job_title(
            session, job_title_id, request.model_dump(exclude_unset=True), actor=admin.email
        )
    except job_title_service.JobTitleNotFoundError:
        raise _not_found() from None
    except job_title_service.JobTitleNameTakenError:
        raise _name_taken() from None


@router.delete("/{job_title_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job_title(job_title_id: str, session: SessionDep, admin: AdminDep) -> None:
    """Remove um cargo que não esteja atribuído a nenhum usuário."""
    try:
        await job_title_service.delete_job_title(session, job_title_id, actor=admin.email)
    except job_title_service.JobTitleNotFoundError:
        raise _not_found() from None
    except job_title_service.JobTitleInUseError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Há usuários com este cargo. Troque o cargo deles antes."
        ) from None
