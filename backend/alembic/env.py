import asyncio

from alembic import context
from sqlalchemy import Connection, DateTime
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.infrastructure.db.models import Base
from app.infrastructure.db.types import UTCDateTime

# Os testes definem sqlalchemy.url; fora deles, vale o DATABASE_URL.
database_url = context.config.get_main_option("sqlalchemy.url") or settings.database_url


def render_item(type_, obj, autogen_context):
    """Mantém as migrations independentes do código da aplicação."""
    if type_ == "type" and isinstance(obj, UTCDateTime):
        return f"sa.{DateTime(timezone=True)!r}"
    return False


OPTIONS = {
    "target_metadata": Base.metadata,
    "render_as_batch": True,  # o SQLite não suporta a maioria dos ALTER TABLE
    "render_item": render_item,
}


def run_migrations_offline() -> None:
    context.configure(url=database_url, literal_binds=True, **OPTIONS)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, **OPTIONS)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    # Não usa build_engine: com as chaves estrangeiras ligadas no SQLite, recriar uma
    # tabela (batch) apagaria em cascata as linhas que apontam para ela.
    engine = create_async_engine(database_url)
    async with engine.connect() as connection:
        await connection.run_sync(run_migrations)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
