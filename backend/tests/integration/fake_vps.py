"""Servidor SSH real, em memória, que faz o papel da VPS nos testes."""

import asyncio
import json
import os
from pathlib import Path

import asyncssh

REPORT = "os=Ubuntu 24.04.1 LTS\ndocker=27.3.1\nram_mb=8192 2048\nreboot=0\n"
CLIENT_KEY = asyncssh.generate_private_key("ssh-ed25519")
PRIVATE_KEY = CLIENT_KEY.export_private_key().decode()


class FakeVps:
    """`answer` recebe o script enviado e devolve a saída e o código de saída."""

    def __init__(self):
        self.answer = self.canned
        self.port = 0
        self._listener = None

    async def start(self, host_key=None, port=0, authorized=CLIENT_KEY):
        public_key = authorized.export_public_key().decode()
        self._listener = await asyncssh.listen(
            "127.0.0.1",
            port,
            server_host_keys=[host_key or asyncssh.generate_private_key("ssh-ed25519")],
            authorized_client_keys=asyncssh.import_authorized_keys(public_key),
            process_factory=self._handle,
            gss_host=None,  # evita uma consulta de DNS que pode levar segundos
        )
        self.port = self._listener.get_port()

    async def stop(self):
        if self._listener:
            self._listener.close()
            await self._listener.wait_closed()
            self._listener = None

    async def _handle(self, process):
        result = await self.answer(await process.stdin.read())
        output, code = result if isinstance(result, tuple) else (result, 0)
        process.stdout.write(output)
        process.exit(code)

    @staticmethod
    async def canned(_script: str) -> str:
        return REPORT

    @staticmethod
    async def run_script(script: str, env: dict[str, str] | None = None) -> tuple[str, int]:
        shell = await asyncio.create_subprocess_exec(
            "sh",
            "-s",
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            env=os.environ | (env or {}),
        )
        output, _ = await shell.communicate(script.encode())
        return output.decode(), shell.returncode


# Guarda em $HOME o que recebeu; "running-<projeto>.json" é o container no ar.
DOCKER_STUB = r"""#!/bin/sh
echo "$*" >> "$HOME/docker-calls"
case "$1" in
  version) echo 27.3.1 ;;
  login) cat > "$HOME/login-password"; echo "$DOCKER_CONFIG" > "$HOME/login-config" ;;
  image) grep -qxF "$3" "$HOME/images" 2>/dev/null ;;
  pull)
    while [ -f "$HOME/hold" ]; do sleep 0.02; done
    if [ -f "$HOME/registry-down" ]; then echo "manifest unknown"; exit 1; fi
    echo "$3" >> "$HOME/images" ;;
  compose)
    [ "$2" = version ] && exit 0
    project=$3; file=$5; shift 5
    case "$1" in
      up) cp "$file" "$HOME/running-$project.json" ;;
      down) rm -f "$HOME/running-$project.json" ;;
      logs) cat "$HOME/container-output" 2>/dev/null ;;
    esac ;;
esac
"""

# Responde 500 se a imagem no ar estiver em "unhealthy"; 000 se não houver nada na porta.
CURL_STUB = r"""#!/bin/sh
for url in "$@"; do :; done
echo "$*" >> "$HOME/curl-calls"
port=${url#http://127.0.0.1:}; port=${port%%/*}
running=$(grep -l "127.0.0.1:$port:" "$HOME"/running-*.json 2>/dev/null | head -n1)
[ -n "$running" ] || { printf 000; exit 7; }
while read -r tag; do
  if grep -q "$tag" "$running"; then printf 500; exit 0; fi
done < "$HOME/unhealthy"
printf 200
"""

SS_STUB = r"""#!/bin/sh
cat "$HOME/listening" 2>/dev/null || true
"""


SUDO_STUB = r"""#!/bin/sh
[ "$1" = -n ] || exit 1
shift
exec "$@"
"""

# "site-<projeto>" guarda o domínio e a porta publicados no Nginx.
SITE_STUB = r"""#!/bin/sh
echo "$*" >> "$HOME/site-calls"
if [ -f "$HOME/site-error" ]; then cat "$HOME/site-error"; exit 1; fi
case "$1" in
  publish) echo "$3 $4" > "$HOME/site-$2"; echo "Domínio publicado: https://$3" ;;
  remove) rm -f "$HOME/site-$2" ;;
esac
"""

STUBS = {
    "docker": DOCKER_STUB,
    "curl": CURL_STUB,
    "ss": SS_STUB,
    "sudo": SUDO_STUB,
    "aponti-site": SITE_STUB,
}


class FakeDockerHost(FakeVps):
    """VPS que executa os scripts de verdade, com os programas dela simulados."""

    def __init__(self, home: Path):
        super().__init__()
        self.home = home
        bin_dir = home / "bin"
        bin_dir.mkdir(parents=True)
        for name, content in STUBS.items():
            (bin_dir / name).write_text(content)
            (bin_dir / name).chmod(0o755)
        (home / "unhealthy").touch()
        env = {"HOME": str(home), "PATH": f"{bin_dir}:{os.environ['PATH']}"}
        self.answer = lambda script: self.run_script(script, env)

    def running(self, project: str) -> dict | None:
        """Serviço que está no ar, ou None."""
        path = self.home / f"running-{project}.json"
        return json.loads(path.read_text())["services"]["app"] if path.exists() else None

    def read(self, name: str) -> str:
        path = self.home / name
        return path.read_text() if path.exists() else ""

    def write(self, name: str, content: str = "") -> None:
        (self.home / name).write_text(content)
