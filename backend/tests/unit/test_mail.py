import smtplib

import pytest
from pydantic import SecretStr
from structlog.testing import capture_logs

from app.core.config import settings
from app.infrastructure.mail.smtp import send_magic_link

LINK = "https://painel.example.com/auth/verify?token=token-sigiloso"


class FakeSMTP:
    """Registra a conversa com o servidor, na ordem."""

    calls: list[tuple] = []

    def __init__(self, host, port, local_hostname=None, timeout=None):
        self.calls.append(("connect", host, port, local_hostname))

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return None

    def starttls(self, context):
        self.calls.append(("starttls", context.check_hostname))

    def login(self, user, password):
        self.calls.append(("login", user, password))

    def send_message(self, message):
        self.calls.append(("send", message))


@pytest.fixture
def smtp(monkeypatch):
    monkeypatch.setattr(FakeSMTP, "calls", [])
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    for name, value in {
        "app_env": "prod",
        "smtp_host": "smtp.example.com",
        "smtp_port": 587,
        "smtp_user": "usuario",
        "smtp_password": SecretStr("senha"),
        "smtp_from": "nao-responda@example.com",
        "smtp_starttls": True,
    }.items():
        monkeypatch.setattr(settings, name, value)
    return FakeSMTP


def test_sends_link_over_tls_in_prod(smtp):
    with capture_logs() as logs:
        send_magic_link("ana@example.com", LINK)

    *handshake, (_, message) = smtp.calls
    assert handshake == [
        # Sem o nome, o smtplib consulta o DNS e pode travar por segundos.
        ("connect", "smtp.example.com", 587, "example.com"),
        ("starttls", True),
        ("login", "usuario", "senha"),
    ]
    assert (message["To"], message["From"]) == ("ana@example.com", "nao-responda@example.com")
    assert LINK in message.get_content()
    assert "token-sigiloso" not in str(logs)


def test_delivery_failure_is_logged_without_the_token(smtp, monkeypatch):
    def refuse(self, message):
        raise smtplib.SMTPException("recusado")

    monkeypatch.setattr(FakeSMTP, "send_message", refuse)

    with capture_logs() as logs:
        send_magic_link("ana@example.com", LINK)

    assert logs[0]["log_level"] == "error"
    assert "token-sigiloso" not in str(logs)


def test_dev_without_smtp_only_logs_the_link(smtp, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "dev")
    monkeypatch.setattr(settings, "smtp_host", "")

    with capture_logs() as logs:
        send_magic_link("ana@example.com", LINK)

    assert logs[0]["link"] == LINK
    assert smtp.calls == []


def test_dev_can_send_to_local_server_without_tls(smtp, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "dev")
    monkeypatch.setattr(settings, "smtp_starttls", False)
    monkeypatch.setattr(settings, "smtp_user", "")

    with capture_logs() as logs:
        send_magic_link("ana@example.com", LINK)

    assert [call[0] for call in smtp.calls] == ["connect", "send"]
    assert logs[0]["link"] == LINK
