from datetime import UTC, datetime

from app.infrastructure.ssh.telemetry import Telemetry, parse_telemetry

UBUNTU = """\
os=Ubuntu 24.04.1 LTS
docker=27.3.1
compose=2.29.7
cpu_before=cpu  1000 0 500 8000 500 0 0 0 0 0
cpu_after=cpu  1030 0 510 8055 505 0 0 0 0 0
ram_mb=7941 1946
disk=  14G   80G
uptime=up 2 weeks, 3 days
boot=1767225600
updates=12;3
reboot=1
"""


def test_reads_a_complete_ubuntu_report():
    assert parse_telemetry(UBUNTU) == Telemetry(
        os="Ubuntu 24.04.1 LTS",
        docker_version="27.3.1",
        compose_version="2.29.7",
        cpu_usage_percent=40.0,  # 40 de 100 ciclos ocupados; espera de disco conta como ociosa
        ram_used_gb=1.9,
        ram_total_gb=7.8,
        disk_used_gb=14.0,
        disk_total_gb=80.0,
        uptime="up 2 weeks, 3 days",
        last_boot_at=datetime(2026, 1, 1, tzinfo=UTC),
        pending_updates=12,
        security_updates=3,
        reboot_required=True,
    )


def test_missing_tools_become_unknown_instead_of_zero():
    """Sem Docker ou apt-check, mostrar 0 faria parecer que está tudo em dia."""
    report = parse_telemetry("os=Debian GNU/Linux 13\ndocker=\ncompose=\nupdates=\nreboot=0\n")

    assert report.os == "Debian GNU/Linux 13"
    assert report.docker_version is None
    assert report.compose_version is None
    assert (report.pending_updates, report.security_updates) == (None, None)
    assert report.cpu_usage_percent is None
    assert report.ram_total_gb is None
    assert report.reboot_required is False


def test_garbage_does_not_break_the_parser():
    report = parse_telemetry(
        "Bem-vindo!\nram_mb=muita\ndisk=\nupdates=E: erro\nboot=ontem\ncpu_before=cpu\n"
    )

    assert report == Telemetry()


def test_idle_cpu_without_elapsed_ticks_is_unknown():
    same = "cpu  1000 0 500 8000 500 0 0 0 0 0"

    assert parse_telemetry(f"cpu_before={same}\ncpu_after={same}\n").cpu_usage_percent is None
