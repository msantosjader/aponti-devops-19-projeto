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

from app.domain.enums import (
    CiStatus,
    DeployStatus,
    EnvironmentName,
    HealthStatus,
    IntegrationStatus,
    ServerProvider,
    ServerStatus,
    UserRole,
)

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


ServerName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
# Nome DNS, IPv4 ou IPv6.
ServerHost = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, pattern=r"^[A-Za-z0-9:][A-Za-z0-9.:-]*$", max_length=255
    ),
]
Port = Annotated[int, Field(ge=1, le=65535)]
SSHUser = Annotated[str, StringConstraints(pattern=r"^[a-z_][a-z0-9_-]{0,31}$")]
SSHPrivateKey = Annotated[SecretStr, Field(max_length=20_000)]


class ServerCreate(CamelModel):
    name: ServerName
    host: ServerHost
    ssh_port: Port = 22
    ssh_user: SSHUser
    provider: ServerProvider = ServerProvider.VPS_PROPRIA
    ssh_private_key: SSHPrivateKey


class ServerUpdate(CamelModel):
    """Campos ausentes ou nulos ficam como estão."""

    name: ServerName | None = None
    host: ServerHost | None = None
    ssh_port: Port | None = None
    ssh_user: SSHUser | None = None
    provider: ServerProvider | None = None
    ssh_private_key: SSHPrivateKey | None = None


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


# Estes valores vão para comandos na VPS e para o Nginx; por isso os formatos restritos.
AppName = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$")]
RepoFullName = Annotated[
    str,
    StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{0,99}[A-Za-z0-9_-]$"),
]
Domain = Annotated[
    str,
    # O formato é conferido antes da conversão para minúsculas.
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        max_length=253,
        pattern=r"^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$",
    ),
]
HealthPath = Annotated[str, StringConstraints(max_length=255, pattern=r"^/[A-Za-z0-9._~/-]*$")]


def _check_branch(value: str) -> str:
    if ".." in value:
        raise ValueError("Nome de branch inválido.")
    return value


Branch = Annotated[
    str,
    StringConstraints(max_length=255, pattern=r"^[A-Za-z0-9][A-Za-z0-9._/-]*$"),
    AfterValidator(_check_branch),
]


Stack = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class AppEnvironmentCreate(CamelModel):
    environment: EnvironmentName
    server_id: str
    branch: Branch
    domain: Domain
    port: Port
    health_path: HealthPath = "/health"


class AppEnvironmentUpdate(CamelModel):
    """Campos ausentes ou nulos ficam como estão. A VPS muda no deploy."""

    branch: Branch | None = None
    domain: Domain | None = None
    port: Port | None = None
    health_path: HealthPath | None = None


class AppCreate(AppEnvironmentCreate):
    """Dados da aplicação e do primeiro ambiente dela."""

    name: AppName
    stack: Stack
    repo_full_name: RepoFullName


class AppUpdate(CamelModel):
    """Nome e repositório não mudam: identificam os containers e as imagens já publicadas."""

    stack: Stack


class AppEnvironmentResponse(CamelModel):
    environment: EnvironmentName
    server_id: str
    branch: str
    domain: str
    port: int
    health_path: str
    health_status: HealthStatus
    current_version: str | None
    last_deploy_at: datetime | None
    published_domain: str | None
    domain_error: str | None


class ApplicationResponse(CamelModel):
    id: str
    name: str
    stack: str
    repo_full_name: str
    ghcr_image: str
    environments: list[AppEnvironmentResponse]


SECRET_MASK = "••••••••"  # noqa: S105  # nosec B105


def _check_env_value(value: str) -> str:
    if "\0" in value:
        raise ValueError("O valor não pode conter caracteres nulos.")
    if value == SECRET_MASK:
        raise ValueError("Informe o valor real; o recebido é a máscara de um segredo.")
    return value


class EnvVarSave(CamelModel):
    key: Annotated[str, StringConstraints(pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")]
    value: Annotated[str, StringConstraints(max_length=10_000), AfterValidator(_check_env_value)]
    # Na dúvida, esconde: marcar um segredo como público é o erro que custa caro.
    is_secret: bool = True


class EnvVarResponse(CamelModel):
    id: str
    app_id: str
    environment: EnvironmentName
    key: str
    value: str
    is_secret: bool
    updated_at: datetime


ShortSha = Annotated[str, AfterValidator(lambda sha: sha[:7])]
OverrideReason = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=5, max_length=300, pattern=r"^[^\r\n]*$"),
]


class DeployRequest(CamelModel):
    environment: EnvironmentName
    # Sem valor, usa a VPS atual do ambiente.
    server_id: str | None = None
    # Libera a produção quando o CI não passou. Fica na auditoria.
    ci_override_reason: OverrideReason | None = None


class CiResponse(CamelModel):
    branch: str
    commit_sha: ShortSha
    commit_message: str
    status: CiStatus
    failed_checks: list[str]
    blocks_deploy: bool


class DeploymentResponse(CamelModel):
    id: str
    app_id: str
    app_name: str
    environment: EnvironmentName
    server_name: str
    version_tag: str
    commit_sha: ShortSha
    commit_message: str
    status: DeployStatus
    health_status: HealthStatus
    ci_status: CiStatus | None
    triggered_by: str
    started_at: datetime
    duration_seconds: int | None  # None enquanto está em andamento
    logs: list[str]


class DeploymentLogsResponse(DeploymentResponse):
    container_logs: list[str] | None = None


class AuditLogResponse(CamelModel):
    id: str
    timestamp: datetime
    actor: str
    action: str
    target: str
    details: str
