from fastapi import APIRouter, HTTPException, status

from app.api.v1.deps import AdminDep, CurrentUserDep, DeveloperDep, SessionDep
from app.api.v1.schemas import ServerCreate, ServerResponse
from app.infrastructure.ssh.client import InvalidPrivateKeyError
from app.services import server_service

router = APIRouter(prefix="/servers", tags=["Servidores"])


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "Servidor não encontrado.")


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
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Chave SSH inválida. Envie a chave privada completa e sem senha.",
        ) from None
    except server_service.ServerNameTakenError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Já existe um servidor com este nome."
        ) from None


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
