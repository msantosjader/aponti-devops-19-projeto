from datetime import UTC, datetime, timedelta, timezone

import pytest
from alembic import command
from sqlalchemy import create_engine, func, inspect, select, text
from sqlalchemy.exc import IntegrityError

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


def test_upgrade_keeps_existing_users_and_their_links(alembic_config, db_path):
    """No SQLite, alterar `users` recria a tabela: os links ligados a ela não podem sumir."""
    command.upgrade(alembic_config, "0001")
    engine = create_engine(f"sqlite:///{db_path}")
    now = "2026-01-01 00:00:00"
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, name, email, role, active, created_at)"
                " VALUES ('u1', 'Ana', 'ana@example.com', 'admin', 1, :now)"
            ),
            {"now": now},
        )
        connection.execute(
            text(
                "INSERT INTO magic_link_tokens (id, user_id, token_hash, expires_at, created_at)"
                " VALUES ('t1', 'u1', 'hash', :now, :now)"
            ),
            {"now": now},
        )

    command.upgrade(alembic_config, "head")

    with engine.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM users")) == 1
        assert connection.scalar(text("SELECT count(*) FROM magic_link_tokens")) == 1
    engine.dispose()
