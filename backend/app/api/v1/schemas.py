"""Formato das requisições e respostas HTTP (ver docs/adr/0001)."""

import re
from datetime import datetime
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
    StringConstraints,
)
from pydantic.alias_generators import to_camel

from app.domain.enums import IntegrationStatus, ServerProvider, ServerStatus, UserRole

Email = Annotated[EmailStr, AfterValidator(str.lower)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
JobTitleName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
JobTitleDescription = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


def _normalize_phone(value: str) -> str:
    """Guarda só os dígitos, com `+` se houver código do país: "(81) 9..." -> "819..."."""
    phone = re.sub(r"[\s().-]", "", value)
    if not re.fullmatch(r"\+?\d{10,15}", phone):
        raise ValueError("Telefone inválido: informe o DDD e o número.")
    return phone


Phone = Annotated[str, AfterValidator(_normalize_phone)]


def _check_github_token(value: SecretStr) -> SecretStr:
    token = value.get_secret_value().strip()
    if not re.fullmatch(r"[A-Za-z0-9_]{20,255}", token):
        raise ValueError("Formato de token inválido.")
    return SecretStr(token)


GitHubToken = Annotated[SecretStr, AfterValidator(_check_github_token)]
# Regra do GitHub para nomes; também impede que o valor altere o caminho da URL da API.
GitHubOwner = Annotated[
    str,
    StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}$"),
]


class CamelModel(BaseModel):
    """Resposta em camelCase, como em frontend/src/types/domain.ts."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class MagicLinkRequest(BaseModel):
    email: Email


class MessageResponse(BaseModel):
    message: str


class VerifyRequest(BaseModel):
    token: Annotated[str, StringConstraints(min_length=1, max_length=200)]


class AuthUserResponse(CamelModel):
    email: str
    name: str
    role: UserRole


class SessionResponse(BaseModel):
    access_token: str
    user: AuthUserResponse


class JobTitleCreate(BaseModel):
    name: JobTitleName
    description: JobTitleDescription = ""


class JobTitleUpdate(BaseModel):
    """Só os campos enviados são alterados (`exclude_unset`)."""

    name: JobTitleName = ""
    description: JobTitleDescription = ""


class JobTitleResponse(CamelModel):
    id: str
    name: str
    description: str


class JobTitleSummary(CamelModel):
    id: str
    name: str


class UserCreate(CamelModel):
    name: Name
    email: Email
    phone: Phone | None = None
    role: UserRole = UserRole.VIEWER
    job_title_id: str | None = None


class UserUpdate(CamelModel):
    """Só os campos enviados são alterados; `null` limpa o telefone ou o cargo."""

    name: Name = ""
    phone: Phone | None = None
    role: UserRole = UserRole.VIEWER
    job_title_id: str | None = None
    active: bool = True


class UserResponse(CamelModel):
    id: str
    name: str
    email: str
    phone: str | None
    role: UserRole
    job_title: JobTitleSummary | None
    active: bool
    last_login_at: datetime | None


class GitHubIntegrationUpdate(BaseModel):
    organization: GitHubOwner
    token: GitHubToken


class GitHubIntegrationResponse(CamelModel):
    """Os valores padrão descrevem a integração ainda não configurada."""

    organization: str = ""
    token_masked: str = ""
    status: IntegrationStatus = IntegrationStatus.DISCONNECTED
    scopes: list[str] = []
    updated_at: datetime | None = None
    updated_by: str | None = None


class GitHubRepoResponse(CamelModel):
    full_name: str
    default_branch: str
    branches: list[str]
    suggested_image: str


class ServerCreate(CamelModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    # Nome DNS, IPv4 ou IPv6.
    host: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, pattern=r"^[A-Za-z0-9:][A-Za-z0-9.:-]*$", max_length=255
        ),
    ]
    ssh_port: Annotated[int, Field(ge=1, le=65535)] = 22
    ssh_user: Annotated[str, StringConstraints(pattern=r"^[a-z_][a-z0-9_-]{0,31}$")]
    provider: ServerProvider = ServerProvider.VPS_PROPRIA
    ssh_private_key: Annotated[SecretStr, Field(max_length=20_000)]


class ServerResponse(CamelModel):
    """A telemetria é `null` até o primeiro teste ou quando o servidor não a informa."""

    id: str
    name: str
    host: str
    ssh_port: int
    ssh_user: str
    provider: ServerProvider
    status: ServerStatus
    host_key_fingerprint: str | None
    last_error: str | None
    last_checked_at: datetime | None
    os: str | None
    docker_version: str | None
    compose_version: str | None
    cpu_usage_percent: float | None
    ram_used_gb: float | None
    ram_total_gb: float | None
    disk_used_gb: float | None
    disk_total_gb: float | None
    uptime: str | None
    last_boot_at: datetime | None
    pending_updates: int | None
    security_updates: int | None
    reboot_required: bool | None
