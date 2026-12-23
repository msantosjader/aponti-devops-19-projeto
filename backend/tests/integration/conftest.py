import shutil
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import settings
from app.domain.enums import UserRole
from app.infrastructure.db.models import User
from app.infrastructure.db.session import build_engine, get_session, get_session_factory
from app.infrastructure.security.jwt import create_access_token
from app.main import app

BACKEND_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def db_path(tmp_path):
    return tmp_path / "test.db"


def make_alembic_config(db_path: Path) -> Config:
    config = Config(BACKEND_ROOT / "alembic.ini")
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_path}")
    return config


@pytest.fixture
def alembic_config(db_path):
    return make_alembic_config(db_path)


@pytest.fixture(scope="session")
def migrated_template(tmp_path_factory):
    """Banco vazio já migrado. Cada teste usa uma cópia, sem repetir as migrations."""
    path = tmp_path_factory.mktemp("db") / "template.db"
    command.upgrade(make_alembic_config(path), "head")
    return path


@pytest.fixture
def migrated_db(migrated_template, db_path):
    shutil.copyfile(migrated_template, db_path)
    return db_path


@pytest.fixture
async def session_factory(migrated_db):
    engine = build_engine(f"sqlite+aiosqlite:///{migrated_db}")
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
