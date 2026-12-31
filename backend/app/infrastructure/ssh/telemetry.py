"""Coleta de telemetria em uma única conexão, sem agente instalado no servidor."""

import re
from dataclasses import dataclass
from datetime import UTC, datetime

# Cada linha sai como chave=valor; o que não existir no servidor fica vazio.
COLLECT_SCRIPT = r"""
export LC_ALL=C
echo "os=$(. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME")"
# Versão do daemon: fica vazia também se o usuário não tiver acesso ao Docker.
echo "docker=$(docker version --format '{{.Server.Version}}' 2>/dev/null)"
echo "compose=$(docker compose version --short 2>/dev/null)"
echo "cpu_before=$(head -n1 /proc/stat)"
sleep 1
echo "cpu_after=$(head -n1 /proc/stat)"
echo "ram_mb=$(free -m | awk '/^Mem:/ {print $2, $3}')"
echo "disk=$(df -BG --output=used,size / | tail -n1)"
echo "uptime=$(uptime -p)"
echo "boot=$(awk '/^btime/ {print $2}' /proc/stat)"
apt_check=/usr/lib/update-notifier/apt-check
echo "updates=$([ -x $apt_check ] && $apt_check 2>&1)"
echo "reboot=$([ -f /var/run/reboot-required ] && echo 1 || echo 0)"
"""


@dataclass(frozen=True)
class Telemetry:
    """`None` significa que o servidor não informou o valor."""

    os: str | None = None
    docker_version: str | None = None
    compose_version: str | None = None
    cpu_usage_percent: float | None = None
    ram_used_gb: float | None = None
    ram_total_gb: float | None = None
    disk_used_gb: float | None = None
    disk_total_gb: float | None = None
    uptime: str | None = None
    last_boot_at: datetime | None = None
    pending_updates: int | None = None
    security_updates: int | None = None
    reboot_required: bool | None = None


def parse_telemetry(output: str) -> Telemetry:
    lines = (line.partition("=") for line in output.splitlines())
    values = {key: value.strip() for key, separator, value in lines if separator}

    ram_total, ram_used = _pair(r"(\d+) (\d+)", values.get("ram_mb"))
    disk_used, disk_total = _pair(r"(\d+)G\s+(\d+)G", values.get("disk"))
    pending, security = _pair(r"(\d+);(\d+)", values.get("updates"))
    boot = values.get("boot", "")
    reboot = values.get("reboot")
    return Telemetry(
        os=_text(values.get("os"), 100),
        docker_version=_text(values.get("docker"), 50),
        compose_version=_text(values.get("compose"), 50),
        cpu_usage_percent=_cpu_usage(values.get("cpu_before", ""), values.get("cpu_after", "")),
        ram_used_gb=None if ram_used is None else round(ram_used / 1024, 1),
        ram_total_gb=None if ram_total is None else round(ram_total / 1024, 1),
        disk_used_gb=disk_used,
        disk_total_gb=disk_total,
        uptime=_text(values.get("uptime"), 100),
        last_boot_at=datetime.fromtimestamp(int(boot), UTC)
        if re.fullmatch(r"\d{1,11}", boot)
        else None,
        pending_updates=pending,
        security_updates=security,
        reboot_required=None if reboot is None else reboot == "1",
    )


def _text(value: str | None, max_length: int) -> str | None:
    return value[:max_length] if value else None


def _pair(pattern: str, value: str | None) -> tuple[int, int] | tuple[None, None]:
    match = re.fullmatch(pattern, value or "")
    return (int(match[1]), int(match[2])) if match else (None, None)


def _cpu_usage(before: str, after: str) -> float | None:
    """Percentual ocupado entre duas leituras de /proc/stat."""
    first, second = _cpu_ticks(before), _cpu_ticks(after)
    if first is None or second is None:
        return None
    total, idle = second[0] - first[0], second[1] - first[1]
    if total <= 0:
        return None
    return round(min(max(100 * (total - idle) / total, 0), 100), 1)


def _cpu_ticks(line: str) -> tuple[int, int] | None:
    # user nice system idle iowait irq softirq steal (guest já está somado em user)
    match = re.match(r"cpu\s+((?:\d+\s+){7}\d+)", line)
    if not match:
        return None
    ticks = [int(tick) for tick in match[1].split()]
    return sum(ticks), ticks[3] + ticks[4]
