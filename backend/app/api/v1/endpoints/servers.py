from fastapi import APIRouter, HTTPException, status

from app.api.v1.deps import AdminDep, CurrentUserDep, DeveloperDep, SessionDep
from app.api.v1.schemas import ServerCreate, ServerResponse, ServerUpdate
from app.infrastructure.ssh.client import InvalidPrivateKeyError
from app.services import server_service

router = APIRouter(prefix="/servers", tags=["Servidores"])


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "Servidor não encontrado.")


def _invalid_key() -> HTTPException:
    return HTTPException(
        status.HTTP_400_BAD_REQUEST,
        "Chave SSH inválida. Envie a chave privada completa e sem senha.",
    )


def _name_taken() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "Já existe um servidor com este nome.")


@router.get("", response_model=list[ServerResponse])
async def list_servers(session: SessionDep, _user: CurrentUserDep):
    return await server_service.list_servers(session)


@router.post("", response_model=ServerResponse, status_code=status.HTTP_201_CREATED)
async def create_server(request: ServerCreate, session: SessionDep, admin: AdminDep):
    """Cadastra a VPS. A chave privada fica cifrada e nunca é devolvida."""
    try:
        return await server_service.create_server(
            session,
            **request.model_dump(exclude={"ssh_private_key"}),
            ssh_private_key=request.ssh_private_key.get_secret_value(),
            actor=admin.email,
        )
    except InvalidPrivateKeyError:
        raise _invalid_key() from None
    except server_service.ServerNameTakenError:
        raise _name_taken() from None


@router.patch("/{server_id}", response_model=ServerResponse)
async def update_server(
    server_id: str, request: ServerUpdate, session: SessionDep, admin: AdminDep
):
    """Altera só os campos enviados. Mudou a conexão? Teste-a de novo."""
    changes = request.model_dump(exclude_none=True)
    if request.ssh_private_key is not None:
        changes["ssh_private_key"] = request.ssh_private_key.get_secret_value()
    try:
        return await server_service.update_server(session, server_id, changes, actor=admin.email)
    except server_service.ServerNotFoundError:
        raise _not_found() from None
    except InvalidPrivateKeyError:
        raise _invalid_key() from None
    except server_service.ServerNameTakenError:
        raise _name_taken() from None


@router.delete("/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_server(server_id: str, session: SessionDep, admin: AdminDep) -> None:
    """Remove o cadastro. A VPS em si não é alterada."""
    try:
        await server_service.delete_server(session, server_id, actor=admin.email)
    except server_service.ServerNotFoundError:
        raise _not_found() from None
    except server_service.ServerInUseError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from None


@router.post("/{server_id}/test", response_model=ServerResponse)
async def test_server(server_id: str, session: SessionDep, user: DeveloperDep):
    """Testa a conexão SSH. Se falhar, devolve `status: offline` e o motivo em `lastError`."""
    try:
        return await server_service.check_server(session, server_id, actor=user.email)
    except server_service.ServerNotFoundError:
        raise _not_found() from None


@router.delete("/{server_id}/host-key", status_code=status.HTTP_204_NO_CONTENT)
async def reset_host_key(server_id: str, session: SessionDep, admin: AdminDep) -> None:
    """Aceita uma nova identidade no próximo teste. Use só se a VPS foi reinstalada."""
    try:
        await server_service.reset_host_key(session, server_id, actor=admin.email)
    except server_service.ServerNotFoundError:
        raise _not_found() from None
