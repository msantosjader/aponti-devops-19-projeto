"""Valores fechados do domínio, iguais aos de frontend/src/types/domain.ts."""

from enum import StrEnum


class UserRole(StrEnum):
    ADMIN = "admin"
    DEVELOPER = "developer"
    VIEWER = "viewer"


class EnvironmentName(StrEnum):
    DEV = "dev"
    STAGING = "staging"
    PROD = "prod"


class ServerProvider(StrEnum):
    VPS_PROPRIA = "vps_propria"
    AWS = "aws"
    OUTRO = "outro"


class ServerStatus(StrEnum):
    ONLINE = "online"
    OFFLINE = "offline"
    CHECKING = "checking"


class DeployStatus(StrEnum):
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    ROLLED_BACK = "rolled_back"


class CiStatus(StrEnum):
    PASSED = "passed"
    FAILED = "failed"
    RUNNING = "running"
    MISSING = "missing"
    UNKNOWN = "unknown"


class HealthStatus(StrEnum):
    HEALTHY = "healthy"
    UNHEALTHY = "unhealthy"
    UNKNOWN = "unknown"


class IntegrationStatus(StrEnum):
    CONNECTED = "connected"
    DISCONNECTED = "disconnected"
