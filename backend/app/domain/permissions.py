"""Regras da matriz de permissões (REQUISITOS.md, seção 2)."""

from app.domain.enums import EnvironmentName, UserRole


def can_change_environment(role: UserRole, environment: EnvironmentName) -> bool:
    """Configurar, editar variáveis ou fazer deploy. Produção é só do admin."""
    if environment is EnvironmentName.PROD:
        return role is UserRole.ADMIN
    return role in (UserRole.ADMIN, UserRole.DEVELOPER)
