import smtplib
import ssl
from email.message import EmailMessage
from email.utils import parseaddr

import structlog

from app.core.config import settings

logger = structlog.get_logger()

TIMEOUT_SECONDS = 15


def send_magic_link(email: str, link: str) -> None:
    """Envia o link de acesso. Em dev, também escreve o link no log.

    Roda depois da resposta HTTP, então uma falha de envio vai para o log em vez
    de virar erro na tela (o que revelaria quais e-mails existem).
    """
    if settings.app_env == "dev":
        logger.info("magic_link_dev", email=email, link=link)
    if not settings.smtp_host:
        return

    message = EmailMessage()
    message["Subject"] = "Seu link de acesso ao Aponti DevOps"
    message["From"] = settings.smtp_from
    message["To"] = email
    message.set_content(
        "Use o link abaixo para entrar. Ele vale por 15 minutos e só funciona uma vez.\n\n"
        f"{link}\n\n"
        "Se você não pediu este acesso, ignore este e-mail.\n"
    )
    # Sem um nome explícito, o smtplib consulta o DNS da máquina e pode travar por segundos.
    sender_domain = parseaddr(settings.smtp_from)[1].rpartition("@")[2]
    try:
        with smtplib.SMTP(
            settings.smtp_host,
            settings.smtp_port,
            local_hostname=sender_domain or None,
            timeout=TIMEOUT_SECONDS,
        ) as server:
            if settings.smtp_starttls:
                server.starttls(context=ssl.create_default_context())
            if settings.smtp_user:
                server.login(settings.smtp_user, settings.smtp_password.get_secret_value())
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        logger.error("magic_link_send_failed", email=email, error=type(exc).__name__)
