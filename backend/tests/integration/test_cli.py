import asyncio

import pytest
from sqlalchemy import create_engine, text

from app import cli


@pytest.fixture
def run_cli(migrated_db, monkeypatch):
    monkeypatch.setattr(cli.settings, "database_url", f"sqlite+aiosqlite:///{migrated_db}")
    return lambda *args: asyncio.run(cli.run(list(args)))


def stored_users(db_path) -> list[tuple]:
    engine = create_engine(f"sqlite:///{db_path}")
    with engine.connect() as connection:
        rows = connection.execute(text("SELECT email, role, active FROM users")).all()
    engine.dispose()
    return [tuple(row) for row in rows]


def test_create_admin_allows_first_access(run_cli, migrated_db):
    assert run_cli("create-admin", "--name", "Ana", "--email", "Ana@Example.com") == 0

    assert stored_users(migrated_db) == [("ana@example.com", "admin", 1)]


def test_create_admin_reports_existing_email(run_cli, migrated_db, capsys):
    run_cli("create-admin", "--name", "Ana", "--email", "ana@example.com")

    assert run_cli("create-admin", "--name", "Ana", "--email", "ana@example.com") == 1
    assert "ana@example.com" in capsys.readouterr().err
    assert len(stored_users(migrated_db)) == 1


def test_create_admin_rejects_invalid_email(run_cli, migrated_db):
    assert run_cli("create-admin", "--name", "Ana", "--email", "sem-arroba") == 1
    assert stored_users(migrated_db) == []
