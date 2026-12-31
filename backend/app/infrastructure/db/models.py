"""Modelos SQLAlchemy. Colunas `*_encrypted` só recebem saída de `encrypt_secret`."""

from datetime import UTC, datetime
from enum import StrEnum
from uuid import uuid4

from sqlalchemy import (
    JSON,
    Enum,
    ForeignKey,
    Index,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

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
from app.infrastructure.db.types import UTCDateTime


def _now() -> datetime:
    return datetime.now(UTC)


def _new_id() -> str:
    return str(uuid4())


def _enum(enum_class: type[StrEnum], name: str) -> Enum:
    """Grava o valor ("admin") em VARCHAR com CHECK, igual em SQLite e PostgreSQL."""
    return Enum(
        enum_class,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=20,
        values_callable=lambda members: [member.value for member in members],
    )


class Base(DeclarativeBase):
    # Nomes previsíveis: o Alembic precisa deles para alterar constraints depois.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


class JobTitle(Base):
    """Cargo ou função na empresa. Informativo: as permissões vêm de `User.role`."""

    __tablename__ = "job_titles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    description: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    phone: Mapped[str | None] = mapped_column(String(16))
    job_title_id: Mapped[str | None] = mapped_column(
        ForeignKey("job_titles.id", ondelete="RESTRICT"), index=True
    )
    role: Mapped[UserRole] = mapped_column(_enum(UserRole, "role"))
    active: Mapped[bool] = mapped_column(default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now)

    job_title: Mapped[JobTitle | None] = relationship(lazy="joined")


class MagicLinkToken(Base):
    __tablename__ = "magic_link_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # SHA-256 em hexadecimal; o token em si nunca é gravado.
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now)


class GitHubIntegration(Base):
    __tablename__ = "github_integrations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    organization: Mapped[str] = mapped_column(String(100))
    token_encrypted: Mapped[str] = mapped_column(Text)
    token_masked: Mapped[str] = mapped_column(String(60))
    status: Mapped[IntegrationStatus] = mapped_column(_enum(IntegrationStatus, "status"))
    scopes: Mapped[list[str]] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now, onupdate=_now)
    updated_by: Mapped[str] = mapped_column(String(254))


class VpsServer(Base):
    __tablename__ = "vps_servers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    host: Mapped[str] = mapped_column(String(255))
    ssh_port: Mapped[int] = mapped_column(default=22)
    ssh_user: Mapped[str] = mapped_column(String(64))
    ssh_private_key_encrypted: Mapped[str] = mapped_column(Text)
    # Identidade gravada na primeira conexão e exigida nas seguintes.
    host_key: Mapped[str | None] = mapped_column(Text)
    host_key_fingerprint: Mapped[str | None] = mapped_column(String(100))
    provider: Mapped[ServerProvider] = mapped_column(
        _enum(ServerProvider, "provider"), default=ServerProvider.VPS_PROPRIA
    )
    # Offline até o primeiro teste SSH; a telemetria abaixo só existe depois dele.
    status: Mapped[ServerStatus] = mapped_column(
        _enum(ServerStatus, "status"), default=ServerStatus.OFFLINE
    )
    os: Mapped[str | None] = mapped_column(String(100))
    docker_version: Mapped[str | None] = mapped_column(String(50))
    compose_version: Mapped[str | None] = mapped_column(String(50))
    cpu_usage_percent: Mapped[float | None]
    ram_used_gb: Mapped[float | None]
    ram_total_gb: Mapped[float | None]
    disk_used_gb: Mapped[float | None]
    disk_total_gb: Mapped[float | None]
    uptime: Mapped[str | None] = mapped_column(String(100))
    last_boot_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    pending_updates: Mapped[int | None]
    security_updates: Mapped[int | None]
    reboot_required: Mapped[bool | None]
    last_checked_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    last_error: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now)


class Application(Base):
    __tablename__ = "applications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    stack: Mapped[str] = mapped_column(String(100))
    repo_full_name: Mapped[str] = mapped_column(String(200))
    ghcr_image: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now)

    environments: Mapped[list["AppEnvironment"]] = relationship(
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
        order_by="AppEnvironment.environment",
    )


DOMAIN_ERROR_LENGTH = 500


class AppEnvironment(Base):
    __tablename__ = "app_environments"
    __table_args__ = (UniqueConstraint("app_id", "environment"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    app_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"))
    environment: Mapped[EnvironmentName] = mapped_column(_enum(EnvironmentName, "environment"))
    server_id: Mapped[str] = mapped_column(
        ForeignKey("vps_servers.id", ondelete="RESTRICT"), index=True
    )
    branch: Mapped[str] = mapped_column(String(255))
    domain: Mapped[str] = mapped_column(String(253), unique=True)
    # Porta em que a aplicação escuta dentro do container.
    port: Mapped[int]
    health_path: Mapped[str] = mapped_column(String(255), default="/health")
    health_status: Mapped[HealthStatus] = mapped_column(
        _enum(HealthStatus, "health_status"), default=HealthStatus.UNKNOWN
    )
    current_version: Mapped[str | None] = mapped_column(String(128))
    last_deploy_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    # Domínio que está no Nginx; difere de `domain` até o próximo deploy depois de uma edição.
    published_domain: Mapped[str | None] = mapped_column(String(253))
    # Por que a última publicação do domínio falhou; None se deu certo.
    domain_error: Mapped[str | None] = mapped_column(String(DOMAIN_ERROR_LENGTH))

    server: Mapped[VpsServer] = relationship()


class ServerPort(Base):
    """Porta da VPS reservada para um ambiente. O container só a expõe em 127.0.0.1."""

    __tablename__ = "server_ports"
    __table_args__ = (UniqueConstraint("app_id", "environment", "server_id"),)

    server_id: Mapped[str] = mapped_column(
        ForeignKey("vps_servers.id", ondelete="CASCADE"), primary_key=True
    )
    port: Mapped[int] = mapped_column(primary_key=True)
    app_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"))
    environment: Mapped[EnvironmentName] = mapped_column(_enum(EnvironmentName, "environment"))


class EnvVar(Base):
    __tablename__ = "env_vars"
    __table_args__ = (UniqueConstraint("app_id", "environment", "key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    app_id: Mapped[str] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"))
    environment: Mapped[EnvironmentName] = mapped_column(_enum(EnvironmentName, "environment"))
    key: Mapped[str] = mapped_column(String(128))
    # Cifrado com `encrypt_secret` quando `is_secret` é verdadeiro; senão, texto puro.
    value: Mapped[str] = mapped_column(Text)
    is_secret: Mapped[bool] = mapped_column(default=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now, onupdate=_now)


class Deployment(Base):
    __tablename__ = "deployments"
    # Garante no banco um único deploy em andamento por ambiente.
    __table_args__ = (
        Index(
            "uq_deployments_running",
            "app_id",
            "environment",
            unique=True,
            sqlite_where=text("status = 'running'"),
            postgresql_where=text("status = 'running'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    app_id: Mapped[str] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), index=True
    )
    environment: Mapped[EnvironmentName] = mapped_column(_enum(EnvironmentName, "environment"))
    # O nome é copiado para o histórico sobreviver à remoção da VPS.
    server_id: Mapped[str | None] = mapped_column(
        ForeignKey("vps_servers.id", ondelete="SET NULL"), index=True
    )
    server_name: Mapped[str] = mapped_column(String(100))
    version_tag: Mapped[str] = mapped_column(String(128))
    commit_sha: Mapped[str] = mapped_column(String(64))
    commit_message: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[DeployStatus] = mapped_column(_enum(DeployStatus, "status"))
    health_status: Mapped[HealthStatus] = mapped_column(
        _enum(HealthStatus, "health_status"), default=HealthStatus.UNKNOWN
    )
    # Resultado do CI quando o deploy começou; None em rollbacks, que não o consultam.
    ci_status: Mapped[CiStatus | None] = mapped_column(_enum(CiStatus, "ci_status"))
    triggered_by: Mapped[str] = mapped_column(String(254))
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, default=_now, index=True)
    duration_seconds: Mapped[int | None]
    logs: Mapped[list[str]] = mapped_column(JSON, default=list)

    app: Mapped[Application] = relationship(lazy="joined")

    @property
    def app_name(self) -> str:
        return self.app.name


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime, default=_now, index=True)
    # E-mail em texto, sem FK: o registro não pode mudar se o usuário for alterado.
    actor: Mapped[str] = mapped_column(String(254))
    action: Mapped[str] = mapped_column(String(50))
    target: Mapped[str] = mapped_column(String(255))
    details: Mapped[str] = mapped_column(Text, default="")
