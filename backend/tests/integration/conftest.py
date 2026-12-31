import asyncio
import os
import shutil
from collections.abc import Iterator
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy import make_url, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.domain.enums import UserRole
from app.infrastructure.db.models import User
from app.infrastructure.db.session import build_engine, get_session, get_session_factory
from app.infrastructure.security.jwt import create_access_token
from app.main import app

BACKEND_ROOT = Path(__file__).resolve().parents[2]


# Sem valor, os testes usam SQLite. Com ele, usam bancos temporários neste PostgreSQL:
#   TEST_POSTGRES_URL=postgresql+asyncpg://usuario:senha@localhost:5432/postgres
POSTGRES_URL = os.environ.get("TEST_POSTGRES_URL", "")


def _run_on_postgres(statement: str) -> None:
    async def run() -> None:
        engine = create_async_engine(POSTGRES_URL, isolation_level="AUTOCOMMIT")
        async with engine.connect() as connection:
            await connection.execute(text(statement))
        await engine.dispose()

    asyncio.run(run())


def _temporary_database(folder: Path, template: str | None = None) -> Iterator[str]:
    """Cria um banco vazio, ou uma cópia de `template`, e o apaga no fim."""
    if not POSTGRES_URL:
        path = folder / "test.db"
        if template:
            shutil.copyfile(make_url(template).database, path)
        yield f"sqlite+aiosqlite:///{path}"
        return
    name = f"teste_{uuid4().hex}"
    source = f" TEMPLATE {make_url(template).database}" if template else ""
    _run_on_postgres(f"CREATE DATABASE {name}{source}")
    yield make_url(POSTGRES_URL).set(database=name).render_as_string(hide_password=False)
    _run_on_postgres(f"DROP DATABASE {name} WITH (FORCE)")


def make_alembic_config(database_url: str) -> Config:
    config = Config(BACKEND_ROOT / "alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    return config


@pytest.fixture
def empty_db(tmp_path):
    yield from _temporary_database(tmp_path)


@pytest.fixture(scope="session")
def migrated_template(tmp_path_factory):
    """Banco vazio já migrado. Cada teste usa uma cópia, sem repetir as migrations."""
    for url in _temporary_database(tmp_path_factory.mktemp("db")):
        command.upgrade(make_alembic_config(url), "head")
        yield url


@pytest.fixture
def migrated_db(migrated_template, tmp_path):
    yield from _temporary_database(tmp_path, migrated_template)


@pytest.fixture
async def session_factory(migrated_db):
    engine = build_engine(migrated_db)
    yield async_sessionmaker(engine, expire_on_commit=False)
    await engine.dispose()


@pytest.fixture
async def session(session_factory):
    async with session_factory() as db_session:
        yield db_session


@pytest.fixture
async def client(session_factory, monkeypatch):
    """Cliente HTTP da API ligado ao banco temporário do teste."""
    monkeypatch.setattr(settings, "app_env", "dev")
    monkeypatch.setattr(settings, "smtp_host", "")  # não envia nada, mesmo com .env local
    monkeypatch.setattr(settings, "jwt_secret", SecretStr("segredo-de-teste-" + "x" * 32))
    monkeypatch.setattr(settings, "frontend_url", "http://painel.example.com")

    async def override_session():
        async with session_factory() as db_session:
            yield db_session

    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[get_session_factory] = lambda: session_factory
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://api.example.com/api/v1"
    ) as http_client:
        yield http_client
    app.dependency_overrides.clear()


@pytest.fixture
def add_user(session):
    async def _add_user(email="dev@example.com", role=UserRole.DEVELOPER, active=True) -> User:
        user = User(name="Pessoa", email=email, role=role, active=active)
        session.add(user)
        await session.commit()
        return user

    return _add_user


@pytest.fixture
def auth_headers():
    def _auth_headers(user: User) -> dict[str, str]:
        return {"Authorization": f"Bearer {create_access_token(user.email, user.role)}"}

    return _auth_headers
