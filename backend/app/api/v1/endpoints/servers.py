from fastapi import APIRouter, HTTPException

from app.api.v1.schemas import ServerCreate, ServerResponse, ServerTestResponse
from app.services.ssh import test_ssh_connection
from app.services.store import store

router = APIRouter(prefix="/servers", tags=["Servidores"])


@router.get("", response_model=list[ServerResponse])
async def list_servers():
    """Lista as VPS cadastradas (sem retornar chaves SSH)."""
    return store.list_servers()


@router.post("", response_model=ServerResponse, status_code=201)
async def create_server(request: ServerCreate):
    """Cadastra uma nova VPS para receber deploys via SSH."""
    return store.create_server(
        name=request.name,
        host=request.host,
        port=request.port,
        ssh_user=request.ssh_user,
        ssh_key=request.ssh_key,
    )


@router.post("/{server_id}/test", response_model=ServerTestResponse)
async def test_server(server_id: str):
    """Executa teste real de conexão SSH e verifica se o Docker está instalado."""
    server_secret = store.get_server_with_key(server_id)
    if server_secret is None:
        raise HTTPException(status_code=404, detail="Servidor não encontrado.")

    ok, message = test_ssh_connection(
        host=server_secret["host"],
        port=server_secret["port"],
        ssh_user=server_secret["ssh_user"],
        ssh_key=server_secret["ssh_key"],
    )
    updated = store.update_server_status(server_id, "online" if ok else "offline")
    if updated is None:
        raise HTTPException(status_code=404, detail="Servidor não encontrado.")

    return ServerTestResponse(
        server_id=updated["id"],
        status=updated["status"],
        message=message,
        last_checked_at=updated["last_checked_at"],
    )


@router.delete("/{server_id}", status_code=204)
async def delete_server(server_id: str):
    """Remove uma VPS cadastrada (bloqueia se alguma aplicação estiver vinculada)."""
    outcome = store.delete_server(server_id)
    if outcome == "not_found":
        raise HTTPException(status_code=404, detail="Servidor não encontrado.")
    if outcome == "in_use":
        raise HTTPException(
            status_code=409,
            detail="Remova as aplicações vinculadas a este servidor antes de excluí-lo.",
        )
