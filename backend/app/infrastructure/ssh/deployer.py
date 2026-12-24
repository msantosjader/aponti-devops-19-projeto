"""Scripts `sh` que a plataforma executa na VPS para publicar uma aplicação.

Segredos só entram pela entrada padrão do SSH e por comandos internos do shell
(`printf`): argumentos de programas ficariam visíveis no `ps` da VPS.
"""

import json
import re
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from enum import StrEnum
from shlex import quote

HEALTH_ATTEMPTS = 20
HEALTH_INTERVAL_SECONDS = 3
HEALTH_REQUEST_TIMEOUT_SECONDS = 5
# Baixar a imagem ou esperar dois health checks (versão nova e restauração).
SCRIPT_TIMEOUT_SECONDS = 600
CONTAINER_LOG_LINES = 100

FIRST_PORT, LAST_PORT = 20000, 29999

# Instalado pelo bootstrap (infra/terraform); mexe no Nginx e nos certificados como root.
SITE_COMMAND = "/usr/local/sbin/aponti-site"
SITE_ERROR_PREFIX = "ERRO: "


class NoFreePortError(Exception):
    pass


class SwitchResult(StrEnum):
    """Última linha impressa por `switch_script`."""

    HEALTHY = "healthy"
    RESTORED = "restored"
    RESTORED_UNHEALTHY = "restored_unhealthy"
    REMOVED = "removed"


@dataclass(frozen=True)
class Release:
    project: str
    image: str
    host_port: int
    container_port: int
    domain: str
    health_path: str
    variables: Mapping[str, str]


def _script(body: str) -> str:
    # Como função, o shell lê tudo antes de executar; senão, um programa que lesse a
    # entrada padrão consumiria o resto do script.
    return f"main() {{\n{body}\n}}\nmain </dev/null 2>&1\n"


def pull_script(*, image: str, username: str, token: str, reuse_local: bool) -> str:
    """Baixa a imagem do GHCR. A credencial vai para uma pasta temporária, removida no fim."""
    reuse = f"""
  if docker image inspect {quote(image)} >/dev/null 2>&1; then
    echo "A imagem já está no servidor."
    return 0
  fi"""
    return _script(f"""  docker version --format '{{{{.Server.Version}}}}' >/dev/null || return 1
  docker compose version >/dev/null || return 1
  command -v curl >/dev/null || {{ echo "Instale o curl no servidor."; return 1; }}
{reuse if reuse_local else ""}
  DOCKER_CONFIG=$(mktemp -d) || return 1
  export DOCKER_CONFIG
  trap 'rm -rf "$DOCKER_CONFIG"' EXIT
  trap 'exit 1' HUP INT TERM
  login=$(printf '%s' {quote(token)} |
    docker login ghcr.io --username {quote(username)} --password-stdin 2>&1) ||
    {{ echo "$login"; return 1; }}
  docker pull --quiet {quote(image)}""")


# Endereços locais em escuta, um por linha (ex.: 127.0.0.1:20000).
LISTENING_SCRIPT = "ss -Hltn | awk '{print $4}'\n"


def parse_listening(output: str) -> set[int]:
    return {int(port) for port in re.findall(r":(\d+)$", output, re.MULTILINE)}


def choose_port(used: Collection[int]) -> int:
    for port in range(FIRST_PORT, LAST_PORT + 1):
        if port not in used:
            return port
    raise NoFreePortError


def compose_file(release: Release) -> str:
    """Arquivo do Compose em JSON, que também é YAML válido e não tem ambiguidade de aspas."""
    content = json.dumps(
        {
            "services": {
                "app": {
                    "image": release.image,
                    "restart": "unless-stopped",
                    # Só a própria VPS alcança a porta; quem publica o domínio é o Nginx.
                    "ports": [f"127.0.0.1:{release.host_port}:{release.container_port}"],
                    # "$" sozinho seria interpolado pelo Compose.
                    "environment": {
                        key: value.replace("$", "$$") for key, value in release.variables.items()
                    },
                    # Sem limite, os logs acabariam ocupando o disco da VPS.
                    "logging": {
                        "driver": "json-file",
                        "options": {"max-size": "10m", "max-file": "3"},
                    },
                }
            }
        },
        # Escapes de emojis (pares substitutos) são válidos em JSON, mas não em YAML.
        ensure_ascii=False,
        indent=2,
    )
    # Já estes caracteres o YAML só aceita escapados.
    return re.sub(
        "[\x7f-\x9f\u2028\u2029\ufeff\ufffe\uffff]", lambda char: f"\\u{ord(char[0]):04x}", content
    )


def switch_script(release: Release) -> str:
    """Troca a versão no ar. Se a nova não responder 200, a anterior é restaurada.

    `compose.yaml` é sempre a última versão que passou no health check. `check` guarda a URL e
    o domínio usados nele: os do ambiente podem ter sido editados desde então.
    """
    url = f"http://127.0.0.1:{release.host_port}{release.health_path}"
    return _script(f"""  umask 077
  mkdir -p "$HOME/.aponti/{release.project}" && cd "$HOME/.aponti/{release.project}" || return 1

  compose() {{
    file=$1
    shift
    docker compose -p {quote(release.project)} -f "$file" "$@"
  }}
  start() {{
    compose "$1" up -d --remove-orphans || return 1
    {{ read -r url; read -r domain; }} < "$2"
    attempt=1
    while [ "$attempt" -le {HEALTH_ATTEMPTS} ]; do
      code=$(curl --noproxy '*' -s -o /dev/null -w '%{{http_code}}' \\
        --max-time {HEALTH_REQUEST_TIMEOUT_SECONDS} \\
        -H "Host: $domain" -H 'X-Forwarded-Proto: https' "$url")
      if [ "$code" = 200 ]; then
        echo "Health check OK na tentativa $attempt."
        return 0
      fi
      attempt=$((attempt + 1))
      sleep {HEALTH_INTERVAL_SECONDS}
    done
    echo "Health check falhou: $url respondeu $code (000 = sem resposta)."
    return 1
  }}

  printf '%s' {quote(compose_file(release))} > compose.next.yaml || return 1
  printf '%s\\n' {quote(url)} {quote(release.domain)} > check.next || return 1
  if start compose.next.yaml check.next; then
    mv check.next check && mv compose.next.yaml compose.yaml || return 1
    echo {SwitchResult.HEALTHY}
    return 0
  fi
  echo "Últimas linhas do container:"
  compose compose.next.yaml logs --no-color --no-log-prefix --tail {CONTAINER_LOG_LINES}
  if [ -f compose.yaml ]; then
    echo "Restaurando a versão anterior."
    if start compose.yaml check; then result={SwitchResult.RESTORED}
    else result={SwitchResult.RESTORED_UNHEALTHY}; fi
  else
    compose compose.next.yaml down --remove-orphans
    result={SwitchResult.REMOVED}
  fi
  rm -f compose.next.yaml check.next
  echo "$result\"""")


def parse_switch(output: str) -> tuple[list[str], SwitchResult | None]:
    """Separa os logs do resultado; None se o script não chegou ao fim."""
    lines = output.splitlines()
    try:
        return lines[:-1], SwitchResult(lines[-1])
    except (IndexError, ValueError):
        return lines, None


def publish_site_script(release: Release) -> str:
    """Aponta o domínio, com HTTPS, para a porta da aplicação. Pode ser repetido sem erro."""
    return _script(f"""  if [ ! -x {SITE_COMMAND} ]; then
    echo "{SITE_ERROR_PREFIX}Esta VPS ainda não publica domínios. Execute o bootstrap de novo."
    return 1
  fi
  sudo -n {SITE_COMMAND} publish {quote(release.project)} \\
    {quote(release.domain)} {release.host_port}""")


def parse_site_error(output: str) -> str:
    for line in reversed(output.splitlines()):
        if line.startswith(SITE_ERROR_PREFIX):
            return line.removeprefix(SITE_ERROR_PREFIX)
    return "Não foi possível publicar o domínio. Veja os logs do deploy."


def remove_script(project: str) -> str:
    """Remove o domínio, o container e os arquivos do ambiente. Pode ser repetido sem erro."""
    return _script(f"""  if [ -x {SITE_COMMAND} ]; then
    sudo -n {SITE_COMMAND} remove {quote(project)} || return 1
  fi
  cd "$HOME/.aponti/{project}" 2>/dev/null || return 0
  for file in compose.next.yaml compose.yaml; do
    [ -f "$file" ] || continue
    docker compose -p {quote(project)} -f "$file" down --remove-orphans || return 1
  done
  cd .. && rm -rf {quote(f"./{project}")}""")


def container_logs_script(project: str) -> str:
    return _script(f"""  cd "$HOME/.aponti/{project}" 2>/dev/null || return 0
  [ -f compose.yaml ] || return 0
  docker compose -p {quote(project)} -f compose.yaml \\
    logs --no-color --no-log-prefix --tail {CONTAINER_LOG_LINES}""")
