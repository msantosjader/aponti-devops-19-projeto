import asyncio
from datetime import UTC, datetime, timedelta, timezone

import pytest
from alembic import command
from sqlalchemy import func, inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import create_async_engine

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
from tests.integration.conftest import POSTGRES_URL, make_alembic_config

EXPECTED_TABLES = {
    "users",
    "job_titles",
    "server_ports",
    "magic_link_tokens",
    "github_integrations",
    "vps_servers",
    "applications",
    "app_environments",
    "env_vars",
    "deployments",
    "audit_logs",
}


def run_sync(database_url, function):
    """Executa `function(connection)` em uma transação, a partir de um teste síncrono."""

    async def run():
        engine = create_async_engine(database_url)
        try:
            async with engine.begin() as connection:
                return await connection.run_sync(function)
        finally:
            await engine.dispose()

    return asyncio.run(run())


def table_names(database_url) -> set[str]:
    names = run_sync(database_url, lambda connection: inspect(connection).get_table_names())
    return set(names) - {"alembic_version"}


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


def test_migration_matches_models(migrated_db):
    command.check(make_alembic_config(migrated_db))


def test_migration_can_be_reverted(migrated_db):
    command.downgrade(make_alembic_config(migrated_db), "base")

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


def test_upgrade_keeps_existing_users_and_their_links(empty_db):
    """No SQLite, alterar `users` recria a tabela: os links ligados a ela não podem sumir."""
    config = make_alembic_config(empty_db)
    command.upgrade(config, "0001")

    def insert(connection):
        connection.execute(
            text(
                "INSERT INTO users (id, name, email, role, active, created_at)"
                " VALUES ('u1', 'Ana', 'ana@example.com', 'admin', true, '2026-01-01 00:00:00')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO magic_link_tokens (id, user_id, token_hash, expires_at, created_at)"
                " VALUES ('t1', 'u1', 'hash', '2026-01-01 00:00:00', '2026-01-01 00:00:00')"
            )
        )

    def count(connection):
        return [
            connection.scalar(text("SELECT count(*) FROM users")),
            connection.scalar(text("SELECT count(*) FROM magic_link_tokens")),
        ]

    run_sync(empty_db, insert)
    command.upgrade(config, "head")

    assert run_sync(empty_db, count) == [1, 1]


@pytest.mark.skipif(not POSTGRES_URL, reason="só o PostgreSQL derruba conexões ao reiniciar")
async def test_recovers_after_the_database_drops_the_connections(session_factory, migrated_db):
    async with session_factory() as session:
        await session.execute(text("SELECT 1"))  # a conexão volta aberta para o pool

    other = create_async_engine(migrated_db)
    async with other.connect() as connection:
        await connection.execute(
            text(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity"
                " WHERE datname = current_database() AND pid <> pg_backend_pid()"
            )
        )
    await other.dispose()

    async with session_factory() as session:
        assert await session.scalar(text("SELECT 1")) == 1
