from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, func, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.domain.enums import DeployStatus, EnvironmentName, UserRole
from app.infrastructure.db.models import (
    AppEnvironment,
    Application,
    Deployment,
    EnvVar,
    MagicLinkToken,
    User,
    VpsServer,
)
from app.infrastructure.db.session import build_engine

BACKEND_ROOT = Path(__file__).resolve().parents[2]

EXPECTED_TABLES = {
    "users",
    "magic_link_tokens",
    "github_integrations",
    "vps_servers",
    "applications",
    "app_environments",
    "env_vars",
    "deployments",
    "audit_logs",
}


@pytest.fixture
def db_path(tmp_path):
    return tmp_path / "test.db"


@pytest.fixture
def alembic_config(db_path):
    config = Config(BACKEND_ROOT / "alembic.ini")
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_path}")
    return config


@pytest.fixture
def migrated_db(alembic_config, db_path):
    command.upgrade(alembic_config, "head")
    return db_path


@pytest.fixture
async def session(migrated_db):
    engine = build_engine(f"sqlite+aiosqlite:///{migrated_db}")
    async with async_sessionmaker(engine, expire_on_commit=False)() as db_session:
        yield db_session
    await engine.dispose()


def table_names(db_path) -> set[str]:
    engine = create_engine(f"sqlite:///{db_path}")
    try:
        return set(inspect(engine).get_table_names()) - {"alembic_version"}
    finally:
        engine.dispose()


def make_user(email: str = "ana@example.com") -> User:
    return User(name="Ana", email=email, role=UserRole.DEVELOPER)


def make_server() -> VpsServer:
    return VpsServer(
        name="vps-01", host="192.0.2.10", ssh_user="deploy", ssh_private_key_encrypted="cifrado"
    )


def make_app(server: VpsServer) -> Application:
    return Application(
        name="portal",
        stack="FastAPI",
        repo_full_name="org/portal",
        ghcr_image="ghcr.io/org/portal",
        environments=[
            AppEnvironment(
                environment=EnvironmentName.STAGING,
                server=server,
                branch="develop",
                domain="staging.example.com",
                port=8080,
            )
        ],
    )


def test_migration_creates_full_schema(migrated_db):
    assert table_names(migrated_db) == EXPECTED_TABLES


def test_migration_matches_models(migrated_db, alembic_config):
    command.check(alembic_config)


def test_migration_can_be_reverted(migrated_db, alembic_config):
    command.downgrade(alembic_config, "base")

    assert table_names(migrated_db) == set()


async def test_user_starts_active_with_generated_id(session):
    user = make_user()
    session.add(user)
    await session.commit()

    assert user.id
    assert user.active is True


async def test_email_is_unique(session):
    session.add_all([make_user(), make_user()])

    with pytest.raises(IntegrityError):
        await session.commit()


async def test_datetimes_come_back_in_utc(session):
    brasilia = timezone(timedelta(hours=-3))
    user = make_user()
    session.add(user)
    await session.flush()
    session.add(
        MagicLinkToken(
            user_id=user.id,
            token_hash="a" * 64,
            expires_at=datetime(2026, 1, 1, 9, 0, tzinfo=brasilia),
        )
    )
    await session.commit()
    session.expunge_all()

    token = (await session.scalars(select(MagicLinkToken))).one()

    assert token.expires_at == datetime(2026, 1, 1, 12, 0, tzinfo=UTC)
    assert token.expires_at.tzinfo is UTC


async def test_naive_datetime_is_rejected(session):
    user = make_user()
    user.last_login_at = datetime(2026, 1, 1, 9, 0)
    session.add(user)

    with pytest.raises(Exception, match="fuso"):
        await session.commit()


async def test_foreign_keys_are_enforced(session):
    session.add(
        MagicLinkToken(user_id="nao-existe", token_hash="b" * 64, expires_at=datetime.now(UTC))
    )

    with pytest.raises(IntegrityError):
        await session.commit()


async def test_env_var_key_is_unique_per_app_and_environment(session):
    app = make_app(make_server())
    session.add(app)
    await session.flush()
    for environment in (EnvironmentName.STAGING, EnvironmentName.DEV):
        session.add(EnvVar(app_id=app.id, environment=environment, key="PORT", value="8080"))
    await session.commit()

    session.add(EnvVar(app_id=app.id, environment=EnvironmentName.DEV, key="PORT", value="9090"))

    with pytest.raises(IntegrityError):
        await session.commit()


async def test_deleting_app_removes_its_children(session):
    app = make_app(make_server())
    session.add(app)
    await session.flush()
    session.add(EnvVar(app_id=app.id, environment=EnvironmentName.STAGING, key="PORT", value="1"))
    session.add(
        Deployment(
            app_id=app.id,
            environment=EnvironmentName.STAGING,
            server_name="vps-01",
            version_tag="v1.0.0",
            commit_sha="abc1234",
            status=DeployStatus.RUNNING,
            triggered_by="ana@example.com",
        )
    )
    await session.commit()

    await session.delete(app)
    await session.commit()

    for model in (AppEnvironment, EnvVar, Deployment):
        assert await session.scalar(select(func.count()).select_from(model)) == 0


async def test_server_in_use_cannot_be_deleted(session):
    server = make_server()
    session.add(make_app(server))
    await session.commit()

    await session.delete(server)

    with pytest.raises(IntegrityError):
        await session.commit()
