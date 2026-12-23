"""Comandos administrativos: `uv run python -m app.cli create-admin --help`."""

import argparse
import asyncio
import sys

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.api.v1.schemas import UserCreate
from app.core.config import settings
from app.domain.enums import UserRole
from app.infrastructure.db.session import build_engine
from app.services.user_service import EmailAlreadyRegisteredError, create_user


async def create_admin(name: str, email: str) -> int:
    try:
        data = UserCreate(name=name, email=email, role=UserRole.ADMIN)
    except ValidationError as exc:
        for error in exc.errors():
            print(f"{error['loc'][0]}: {error['msg']}", file=sys.stderr)
        return 1

    engine = build_engine(settings.database_url)
    try:
        async with async_sessionmaker(engine, expire_on_commit=False)() as session:
            await create_user(
                session, name=data.name, email=data.email, role=data.role, actor="cli"
            )
    except EmailAlreadyRegisteredError:
        print(f"Já existe um usuário com o e-mail {data.email}.", file=sys.stderr)
        return 1
    finally:
        await engine.dispose()
    print(f"Admin {data.email} criado.")
    return 0


async def run(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    admin = commands.add_parser("create-admin", help="cria o primeiro admin da plataforma")
    admin.add_argument("--name", required=True)
    admin.add_argument("--email", required=True)
    args = parser.parse_args(argv)
    return await create_admin(args.name, args.email)


if __name__ == "__main__":
    sys.exit(asyncio.run(run()))
