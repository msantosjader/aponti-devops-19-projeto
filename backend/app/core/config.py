from typing import Literal, Self

from cryptography.fernet import Fernet
from pydantic import EmailStr, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MIN_JWT_SECRET_LENGTH = 32


class Settings(BaseSettings):
    """Configurações da aplicação carregadas de variáveis de ambiente (.env)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["dev", "prod"] = "dev"
    database_url: str = "sqlite+aiosqlite:///./aponti.db"
    frontend_url: str = "http://localhost:5173"

    jwt_secret: SecretStr = SecretStr("")
    encryption_key: SecretStr = SecretStr("")

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from: str = ""
    smtp_starttls: bool = True

    # Primeiro acesso: criado ao iniciar a API se ainda não houver nenhum admin.
    admin_name: str = "Administrador"
    admin_email: EmailStr | Literal[""] = ""

    @field_validator("encryption_key")
    @classmethod
    def _check_encryption_key(cls, value: SecretStr) -> SecretStr:
        key = value.get_secret_value()
        if key:
            try:
                Fernet(key)
            except ValueError as exc:
                raise ValueError("ENCRYPTION_KEY não é uma chave Fernet válida.") from exc
        return value

    @field_validator("admin_email")
    @classmethod
    def _normalize_admin_email(cls, value: str) -> str:
        return value.lower()

    @model_validator(mode="after")
    def _require_secrets_in_prod(self) -> Self:
        if self.app_env != "prod":
            return self
        if len(self.jwt_secret.get_secret_value()) < MIN_JWT_SECRET_LENGTH:
            raise ValueError(
                f"JWT_SECRET precisa ter ao menos {MIN_JWT_SECRET_LENGTH} caracteres em produção."
            )
        if not self.encryption_key.get_secret_value():
            raise ValueError("ENCRYPTION_KEY é obrigatória em produção.")
        # O login é só por e-mail: sem SMTP ninguém entra.
        if not self.smtp_host:
            raise ValueError("SMTP_HOST é obrigatório em produção.")
        if not self.smtp_from:
            raise ValueError("SMTP_FROM é obrigatório em produção.")
        if not self.smtp_starttls:
            raise ValueError("SMTP_STARTTLS não pode ser desligado em produção.")
        return self


settings = Settings()
