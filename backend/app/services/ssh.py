import base64
import os
import re
import shlex
import shutil
import subprocess  # nosec B404
import tempfile
from pathlib import Path

_SAFE_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,48}$")
_SAFE_REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_SAFE_TAG_RE = re.compile(r"^[A-Za-z0-9_.-]{1,80}$")
_SAFE_BRANCH_RE = re.compile(r"^[A-Za-z0-9_./-]{1,100}$")
_SAFE_ENV_KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")


def _run_ssh(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    remote_cmd: str,
    timeout: int = 120,
) -> tuple[int, str, str]:
    ssh_bin = shutil.which("ssh")
    if ssh_bin is None:
        return 127, "", "Binário 'ssh' não encontrado no servidor do Trilho."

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
            "ConnectTimeout=10",
            "-o",
            "StrictHostKeyChecking=no",
            "-o",
            "UserKnownHostsFile=/dev/null",
            f"{ssh_user}@{host}",
            remote_cmd,
        ]
        result = subprocess.run(  # noqa: S603  # nosec B603
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return result.returncode, result.stdout, result.stderr
    except subprocess.TimeoutExpired:
        return 124, "", f"Tempo esgotado ao executar comando em {ssh_user}@{host}:{port}."
    except OSError as exc:
        return 1, "", f"Erro ao executar SSH: {exc}"
    finally:
        key_path.unlink(missing_ok=True)


def test_ssh_connection(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    timeout: int = 10,
) -> tuple[bool, str]:
    """Executa um teste SSH real e verifica se o Docker está disponível na VPS."""
    code, out, err = _run_ssh(
        host=host,
        port=port,
        ssh_user=ssh_user,
        ssh_key=ssh_key,
        remote_cmd="echo TRILHO_OK && (docker --version 2>/dev/null || echo NO_DOCKER)",
        timeout=timeout + 5,
    )
    if code != 0:
        detail = (err or out or "Falha na autenticação SSH.").strip().splitlines()
        return False, f"Falha SSH: {detail[-1] if detail else 'Falha na autenticação SSH.'}"

    lines = [line.strip() for line in out.splitlines() if line.strip()]
    if "NO_DOCKER" in lines:
        return True, "SSH conectado com sucesso (aviso: Docker ainda não instalado na VPS)."
    docker_line = next((line for line in lines if line.startswith("Docker version")), "")
    if docker_line:
        return True, f"SSH conectado com sucesso ({docker_line})."
    return True, "SSH conectado com sucesso."


def _format_env_file(env_vars: dict[str, str]) -> str:
    lines: list[str] = []
    for key, value in sorted(env_vars.items()):
        if not _SAFE_ENV_KEY_RE.match(key):
            continue
        clean_val = value.replace("\n", "").replace("\r", "")
        lines.append(f"{key}={clean_val}")
    return "\n".join(lines) + ("\n" if lines else "")


def deploy_build_on_vps(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    app_name: str,
    repo_full_name: str,
    branch: str,
    app_port: int,
    env_vars: dict[str, str],
    image_tag: str | None = None,
    cookbook_files: list[dict[str, str]] | None = None,
    github_token: str | None = None,
) -> dict[str, object]:
    """Faz clone/pull na VPS, injeta arquivos do cookbook se faltarem, builda e sobe."""
    if not _SAFE_NAME_RE.match(app_name):
        return {"ok": False, "tag": image_tag or "unknown", "logs": ["Nome de app inválido."]}
    if not _SAFE_REPO_RE.match(repo_full_name):
        return {"ok": False, "tag": image_tag or "unknown", "logs": ["Repositório inválido."]}
    if not _SAFE_BRANCH_RE.match(branch):
        return {"ok": False, "tag": image_tag or "unknown", "logs": ["Branch inválida."]}
    if image_tag and not _SAFE_TAG_RE.match(image_tag):
        return {"ok": False, "tag": image_tag, "logs": ["Tag de imagem inválida."]}

    app_dir = f"/opt/trilho/apps/{app_name}"
    repo_url = f"https://github.com/{repo_full_name}.git"
    env_b64 = base64.b64encode(_format_env_file(env_vars).encode("utf-8")).decode("ascii")
    requested_tag = shlex.quote(image_tag or "")

    # Injeta apenas arquivos de build do cookbook que ainda não existam no repositório.
    inject_lines: list[str] = []
    allowed_inject = {"Dockerfile", "nginx.conf", ".dockerignore"}
    for item in cookbook_files or []:
        output_name = item.get("output", "")
        if output_name not in allowed_inject:
            continue
        target_file = f"{app_dir}/{output_name}"
        content_b64 = base64.b64encode(item.get("content", "").encode("utf-8")).decode("ascii")
        inject_lines.append(
            f"if [ ! -f {shlex.quote(target_file)} ] || "
            f"! git -C {shlex.quote(app_dir)} ls-files --error-unmatch "
            f"{shlex.quote(output_name)} >/dev/null 2>&1; then "
            f'echo "Aplicando {output_name} do cookbook (ausente no repo)."; '
            f"echo {shlex.quote(content_b64)} | base64 -d > {shlex.quote(target_file)}; fi"
        )

    # Passa o token via header efêmero (nunca grava no .git/config nem exibe em logs).
    git_auth_prefix = ""
    auth_setup_lines: list[str] = []
    if github_token:
        basic = base64.b64encode(f"x-access-token:{github_token}".encode()).decode("ascii")
        auth_setup_lines.append(
            f"GIT_AUTH_HEADER=\"Authorization: Basic $(echo {shlex.quote(basic)} | tr -d '\\n')\""
        )
        git_auth_prefix = '-c "http.https://github.com/.extraheader=$GIT_AUTH_HEADER" '

    script = "\n".join(
        [
            "set -e",
            "command -v docker >/dev/null || { echo 'Docker não instalado na VPS.'; exit 1; }",
            "command -v git >/dev/null || { echo 'Git não instalado na VPS.'; exit 1; }",
            *auth_setup_lines,
            f"mkdir -p {shlex.quote(app_dir)}",
            f"if [ ! -d {shlex.quote(app_dir)}/.git ]; then",
            f"  git {git_auth_prefix}clone --depth 1 -b {shlex.quote(branch)} "
            f"{shlex.quote(repo_url)} {shlex.quote(app_dir)}",
            "else",
            f"  git {git_auth_prefix}-C {shlex.quote(app_dir)} "
            f"fetch --depth 1 origin {shlex.quote(branch)}",
            f"  git -C {shlex.quote(app_dir)} checkout -B {shlex.quote(branch)} FETCH_HEAD",
            "fi",
            "unset GIT_AUTH_HEADER",
            *inject_lines,
            f"TAG={requested_tag}",
            f'if [ -z "$TAG" ]; then '
            f"TAG=$(git -C {shlex.quote(app_dir)} rev-parse --short HEAD); fi",
            f'IMAGE="trilho/{app_name}:$TAG"',
            f"echo {shlex.quote(env_b64)} | base64 -d > {shlex.quote(app_dir)}/.env.trilho",
            f"chmod 600 {shlex.quote(app_dir)}/.env.trilho",
            'echo "TRILHO_TAG=$TAG"',
            'echo "Buildando $IMAGE..."',
            f'docker build -t "$IMAGE" {shlex.quote(app_dir)}',
            f"docker rm -f {shlex.quote(app_name)} >/dev/null 2>&1 || true",
            f"docker run -d --name {shlex.quote(app_name)} --restart unless-stopped "
            f"-p {app_port}:{app_port} --env-file {shlex.quote(app_dir)}/.env.trilho "
            '"$IMAGE"',
            "sleep 2",
            f'STATE=$(docker inspect --format "{{{{.State.Running}}}} {{{{.State.Restarting}}}}" '
            f"{shlex.quote(app_name)} 2>/dev/null || echo 'false false')",
            'echo "TRILHO_STATE=$STATE"',
            f"docker ps --filter name=^{app_name}$ --format '{{{{.Status}}}}'",
            f"docker logs --tail 25 {shlex.quote(app_name)} 2>&1 || true",
        ]
    )

    code, out, err = _run_ssh(
        host=host,
        port=port,
        ssh_user=ssh_user,
        ssh_key=ssh_key,
        remote_cmd=f"sh -c {shlex.quote(script)}",
        timeout=300,
    )
    combined = [line for line in (out + ("\n" + err if err else "")).splitlines() if line.strip()]
    if github_token:
        combined = [line.replace(github_token, "***") for line in combined]
    resolved_tag = image_tag or "latest"
    container_ok = code == 0
    for line in combined:
        if line.startswith("TRILHO_TAG="):
            resolved_tag = line.removeprefix("TRILHO_TAG=").strip()
        elif line.startswith("TRILHO_STATE="):
            container_ok = line.removeprefix("TRILHO_STATE=").strip() == "true false"
    return {
        "ok": code == 0 and container_ok,
        "tag": resolved_tag,
        "logs": combined[-40:],
    }


def rollback_on_vps(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    app_name: str,
    app_port: int,
    image_tag: str,
) -> dict[str, object]:
    """Reativa uma tag de imagem local já buildada anteriormente na VPS."""
    if not _SAFE_NAME_RE.match(app_name) or not _SAFE_TAG_RE.match(image_tag):
        return {"ok": False, "logs": ["Nome de app ou tag inválida."]}

    app_dir = f"/opt/trilho/apps/{app_name}"
    image = f"trilho/{app_name}:{image_tag}"
    script = "\n".join(
        [
            "set -e",
            f"docker image inspect {shlex.quote(image)} >/dev/null",
            f"docker rm -f {shlex.quote(app_name)} >/dev/null 2>&1 || true",
            "ENV_FLAG=''",
            f"if [ -f {shlex.quote(app_dir)}/.env.trilho ]; then "
            f'ENV_FLAG="--env-file {shlex.quote(app_dir)}/.env.trilho"; fi',
            f"docker run -d --name {shlex.quote(app_name)} --restart unless-stopped "
            f"-p {app_port}:{app_port} $ENV_FLAG {shlex.quote(image)}",
            "sleep 2",
            f'STATE=$(docker inspect --format "{{{{.State.Running}}}} {{{{.State.Restarting}}}}" '
            f"{shlex.quote(app_name)} 2>/dev/null || echo 'false false')",
            'echo "TRILHO_STATE=$STATE"',
            f"docker logs --tail 25 {shlex.quote(app_name)} 2>&1 || true",
        ]
    )
    code, out, err = _run_ssh(
        host=host,
        port=port,
        ssh_user=ssh_user,
        ssh_key=ssh_key,
        remote_cmd=f"sh -c {shlex.quote(script)}",
        timeout=60,
    )
    combined = [line for line in (out + ("\n" + err if err else "")).splitlines() if line.strip()]
    container_ok = code == 0
    for line in combined:
        if line.startswith("TRILHO_STATE="):
            container_ok = line.removeprefix("TRILHO_STATE=").strip() == "true false"
    return {"ok": code == 0 and container_ok, "logs": combined[-40:]}


def stop_container_on_vps(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    app_name: str,
) -> dict[str, object]:
    """Para o container da aplicação na VPS via SSH."""
    if not _SAFE_NAME_RE.match(app_name):
        return {"ok": False, "logs": ["Nome de app inválido."]}
    code, out, err = _run_ssh(
        host=host,
        port=port,
        ssh_user=ssh_user,
        ssh_key=ssh_key,
        remote_cmd=f"docker stop {shlex.quote(app_name)} 2>&1",
        timeout=30,
    )
    lines = [line for line in (out + ("\n" + err if err else "")).splitlines() if line.strip()]
    return {"ok": code == 0, "logs": lines or ["Container parado."]}


def remove_container_on_vps(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    app_name: str,
) -> dict[str, object]:
    """Remove o container da aplicação na VPS (best-effort)."""
    if not _SAFE_NAME_RE.match(app_name):
        return {"ok": False, "logs": ["Nome de app inválido."]}
    code, out, err = _run_ssh(
        host=host,
        port=port,
        ssh_user=ssh_user,
        ssh_key=ssh_key,
        remote_cmd=f"docker rm -f {shlex.quote(app_name)} >/dev/null 2>&1 || true",
        timeout=30,
    )
    lines = [line for line in (out + ("\n" + err if err else "")).splitlines() if line.strip()]
    return {"ok": code == 0, "logs": lines}


def fetch_container_logs(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    app_name: str,
    tail: int = 50,
) -> tuple[bool, list[str]]:
    if not _SAFE_NAME_RE.match(app_name):
        return False, ["Nome de app inválido."]
    safe_tail = max(1, min(int(tail), 500))
    code, out, err = _run_ssh(
        host=host,
        port=port,
        ssh_user=ssh_user,
        ssh_key=ssh_key,
        remote_cmd=f"docker logs --tail {safe_tail} {shlex.quote(app_name)} 2>&1",
        timeout=15,
    )
    lines = [line for line in (out + ("\n" + err if err else "")).splitlines() if line.strip()]
    return code == 0, lines


def _parse_used_ports(raw_output: str) -> set[int]:
    ports: set[int] = set()
    # Captura portas de `docker ps --format '{{.Ports}}'` (ex.: :8080->, :9000-9001->)
    for match in re.finditer(r":(\d+)(?:-(\d+))?->", raw_output):
        start = int(match.group(1))
        end = int(match.group(2)) if match.group(2) else start
        if 1 <= start <= end <= 65535 and (end - start) <= 100:
            ports.update(range(start, end + 1))
    # Captura portas de `ss -tln` (ex.: LISTEN 0 4096 127.0.0.1:8000)
    for line in raw_output.splitlines():
        if "LISTEN" not in line:
            continue
        for match in re.finditer(r":(\d+)\s", line):
            val = int(match.group(1))
            if 1 <= val <= 65535:
                ports.add(val)
    return ports


def find_free_port_on_vps(
    *,
    host: str,
    port: int,
    ssh_user: str,
    ssh_key: str,
    preferred: int = 8080,
    extra_used: set[int] | None = None,
) -> tuple[int, list[int]]:
    """Consulta portas realmente em uso na VPS (Docker/ss) e devolve a primeira livre."""
    code, out, _ = _run_ssh(
        host=host,
        port=port,
        ssh_user=ssh_user,
        ssh_key=ssh_key,
        remote_cmd="docker ps --format '{{.Ports}}' 2>/dev/null; ss -tln 2>/dev/null || true",
        timeout=10,
    )
    used = set(extra_used or ())
    if code == 0:
        used.update(_parse_used_ports(out))
    if host in ("127.0.0.1", "localhost"):
        used.update({8000, 5173})

    candidate = max(1024, min(preferred, 65535))
    while candidate in used and candidate < 65535:
        candidate += 1
    return candidate, sorted(used)
