import asyncio
from dataclasses import dataclass

import asyncssh

CONNECT_TIMEOUT_SECONDS = 10
COMMAND_TIMEOUT_SECONDS = 30
KEEPALIVE_SECONDS = 15


class SSHError(Exception):
    """Falha de conexão ou execução; a mensagem pode ser mostrada ao usuário."""


class InvalidPrivateKeyError(Exception):
    pass


@dataclass(frozen=True)
class SSHTarget:
    host: str
    port: int
    user: str
    private_key: str
    host_key: str | None  # None na primeira conexão


@dataclass(frozen=True)
class SSHResult:
    output: str
    host_key: str
    succeeded: bool = True


class _FirstContact(asyncssh.SSHClient):
    """Aceita a chave de host apresentada por um servidor ainda desconhecido."""

    def validate_host_public_key(self, host, addr, port, key) -> bool:
        return True


def check_private_key(private_key: str) -> None:
    try:
        asyncssh.import_private_key(private_key)
    except (asyncssh.KeyImportError, asyncssh.KeyEncryptionError) as exc:
        raise InvalidPrivateKeyError from exc


def host_key_fingerprint(host_key: str) -> str:
    return asyncssh.import_public_key(host_key).get_fingerprint()


async def run_script(
    target: SSHTarget,
    script: str,
    *,
    command_timeout: float | None = None,
    check: bool = True,
) -> SSHResult:
    """Executa um script `sh` no servidor.

    Com `check=False`, a falha do script não gera erro: veja `SSHResult.succeeded`.

    A chave de host é aceita na primeira conexão e exigida nas seguintes: se mudar,
    outro servidor pode estar respondendo no lugar, e nada é enviado a ele.
    """
    known = target.host_key
    try:
        async with asyncssh.connect(
            target.host,
            target.port,
            username=target.user,
            client_keys=[asyncssh.import_private_key(target.private_key)],
            known_hosts=([asyncssh.import_public_key(known)] if known else [], [], []),
            client_factory=None if known else _FirstContact,
            connect_timeout=CONNECT_TIMEOUT_SECONDS,
            login_timeout=CONNECT_TIMEOUT_SECONDS,
            # Percebe a queda da rede sem esperar o tempo limite do comando.
            keepalive_interval=KEEPALIVE_SECONDS,
            # Ignora a configuração SSH e o ssh-agent da máquina onde a API roda.
            config=None,
            agent_path=None,
        ) as connection:
            async with asyncio.timeout(command_timeout or COMMAND_TIMEOUT_SECONDS):
                # Pela entrada padrão, o script não depende do shell de login do usuário.
                result = await connection.run("sh -s", input=script, check=check, errors="replace")
            host_key = connection.get_server_host_key().export_public_key().decode().strip()
            return SSHResult(
                output=str(result.stdout),
                host_key=host_key,
                succeeded=result.exit_status == 0,
            )
    except TimeoutError as exc:
        raise SSHError("Tempo esgotado: o servidor não respondeu.") from exc
    except asyncssh.PermissionDenied as exc:
        raise SSHError("O servidor recusou o usuário ou a chave SSH.") from exc
    except (asyncssh.HostKeyNotVerifiable, asyncssh.KeyExchangeFailed) as exc:
        if known is None:
            raise SSHError("Não foi possível negociar uma conexão segura.") from exc
        raise SSHError(
            "A identidade do servidor mudou. Se ele foi reinstalado, peça a um admin para"
            " redefinir a chave de host; senão, investigue antes de conectar."
        ) from exc
    except asyncssh.ProcessError as exc:
        raise SSHError(f"O comando falhou no servidor (código {exc.exit_status}).") from exc
    except (OSError, asyncssh.Error) as exc:
        raise SSHError("Não foi possível conectar ao servidor.") from exc
