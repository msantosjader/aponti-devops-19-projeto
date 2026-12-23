import pytest

from app.domain.enums import EnvironmentName, UserRole
from app.domain.permissions import can_change_environment


@pytest.mark.parametrize(
    ("role", "allowed"),
    [
        (UserRole.ADMIN, {"dev", "staging", "prod"}),
        (UserRole.DEVELOPER, {"dev", "staging"}),
        (UserRole.VIEWER, set()),
    ],
)
def test_environments_each_role_can_change(role, allowed):
    """Matriz de permissões do REQUISITOS.md, seção 2."""
    assert {env.value for env in EnvironmentName if can_change_environment(role, env)} == allowed
