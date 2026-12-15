from fastapi import APIRouter, HTTPException

from app.api.v1.schemas import ServerCreate, ServerResponse, ServerTestResponse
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
    """Testa a conexão com a VPS (simulado até o adaptador SSH ser adicionado)."""
    server = store.mark_server_tested(server_id)
    if server is None:
        raise HTTPException(status_code=404, detail="Servidor não encontrado.")
    return ServerTestResponse(
        server_id=server["id"],
        status=server["status"],
        message="Teste simulado concluído (adaptador SSH pendente).",
        last_checked_at=server["last_checked_at"],
    )
