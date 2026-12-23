import pytest
from sqlalchemy import select

from app import main
from app.core.config import settings
from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog, User


@pytest.fixture
def start_api(session_factory, monkeypatch):
    """Executa a inicialização da API contra o banco do teste."""
    monkeypatch.setattr(main, "SessionLocal", session_factory)
    monkeypatch.setattr(settings, "admin_name", "Ana")
    monkeypatch.setattr(settings, "admin_email", "ana@example.com")

    async def _start_api():
        async with main.app.router.lifespan_context(main.app):
            pass

    return _start_api


async def test_first_start_creates_configured_admin(start_api, session):
    await start_api()

    user = (await session.scalars(select(User))).one()
    assert (user.name, user.email, user.role, user.active) == (
        "Ana",
        "ana@example.com",
        UserRole.ADMIN,
        True,
    )
    assert (await session.scalars(select(AuditLog))).one().action == "user_create"


async def test_restart_does_not_duplicate_admin(start_api, session):
    await start_api()
    await start_api()

    assert len((await session.scalars(select(User))).all()) == 1


async def test_restart_does_not_restore_revoked_admin(start_api, add_user, session):
    await add_user(email="outro@example.com", role=UserRole.ADMIN)
    revoked = await add_user(email="ana@example.com", role=UserRole.ADMIN, active=False)

    await start_api()

    await session.refresh(revoked)
    assert revoked.active is False


async def test_changing_configured_email_does_not_add_second_admin(start_api, add_user, session):
    await add_user(email="outro@example.com", role=UserRole.ADMIN)

    await start_api()

    assert [user.email for user in await session.scalars(select(User))] == ["outro@example.com"]


async def test_starts_without_configured_admin(start_api, session, monkeypatch):
    monkeypatch.setattr(settings, "admin_email", "")

    await start_api()

    assert (await session.scalars(select(User))).all() == []
