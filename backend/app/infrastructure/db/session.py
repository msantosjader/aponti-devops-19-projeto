from collections.abc import AsyncIterator

from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings


def build_engine(database_url: str) -> AsyncEngine:
    # Sem o pre_ping, as primeiras requisições depois de o PostgreSQL reiniciar falhariam.
    engine = create_async_engine(database_url, pool_pre_ping=True)
    if engine.dialect.name == "sqlite":
        # O SQLite só respeita chaves estrangeiras se isto for ligado em cada conexão.
        @event.listens_for(engine.sync_engine, "connect")
        def _enable_foreign_keys(dbapi_connection, _record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


engine = build_engine(settings.database_url)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """Dependency para tarefas em segundo plano, que duram mais que a requisição."""
    return SessionLocal


async def get_session() -> AsyncIterator[AsyncSession]:
    """Dependency do FastAPI: uma sessão por requisição."""
    async with SessionLocal() as session:
        yield session
