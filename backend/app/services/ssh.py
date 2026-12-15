import os
import shutil
import subprocess  # nosec B404
import tempfile
from pathlib import Path


def test_ssh_connection(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    timeout: int = 10,
) -> tuple[bool, str]:
    """Executa um teste SSH real e verifica se o Docker está disponível na VPS."""
    ssh_bin = shutil.which("ssh")
    if ssh_bin is None:
        return False, "Binário 'ssh' não encontrado no servidor do Trilho."

    key_content = ssh_key.strip() + "\n"
    fd, key_path_str = tempfile.mkstemp(prefix="trilho_ssh_", suffix=".key")
    key_path = Path(key_path_str)
    try:
        os.chmod(key_path, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(key_content)

        cmd = [
            ssh_bin,
            "-i",
            str(key_path),
            "-p",
            str(port),
            "-o",
            "BatchMode=yes",
            "-o",
            f"ConnectTimeout={timeout}",
            "-o",
            "StrictHostKeyChecking=no",
            "-o",
            "UserKnownHostsFile=/dev/null",
            f"{ssh_user}@{host}",
            "echo TRILHO_OK && (docker --version 2>/dev/null || echo NO_DOCKER)",
        ]
        result = subprocess.run(  # noqa: S603  # nosec B603
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout + 5,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return False, f"Tempo esgotado ao conectar em {ssh_user}@{host}:{port}."
    except OSError as exc:
        return False, f"Erro ao executar SSH: {exc}"
    finally:
        key_path.unlink(missing_ok=True)

    if result.returncode != 0:
        err = (result.stderr or result.stdout or "Falha desconhecida").strip().splitlines()
        detail = err[-1] if err else "Falha na autenticação SSH."
        return False, f"Falha SSH: {detail}"

    lines = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    if "NO_DOCKER" in lines:
        return True, "SSH conectado com sucesso (aviso: Docker ainda não instalado na VPS)."
    docker_line = next((line for line in lines if line.startswith("Docker version")), "")
    if docker_line:
        return True, f"SSH conectado com sucesso ({docker_line})."
    return True, "SSH conectado com sucesso."
