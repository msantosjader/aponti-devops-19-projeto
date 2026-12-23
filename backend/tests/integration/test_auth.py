import hashlib
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import pytest
from sqlalchemy import select, update
from structlog.testing import capture_logs

from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog, MagicLinkToken, User


async def request_link(client, email: str) -> tuple[object, str | None]:
    """Pede o link e devolve a resposta e o token que saiu no log de dev."""
    with capture_logs() as logs:
        response = await client.post("/auth/magic-link", json={"email": email})
    links = [entry["link"] for entry in logs if "link" in entry]
    if not links:
        return response, None
    assert links[0].startswith("http://painel.example.com/auth/verify?token=")
    return response, parse_qs(urlsplit(links[0]).query)["token"][0]


async def test_full_magic_link_flow(client, add_user, session):
    user = await add_user(role=UserRole.VIEWER)

    response, token = await request_link(client, user.email)
    assert response.status_code == 200

    verified = await client.post("/auth/verify", json={"token": token})

    assert verified.status_code == 200
    body = verified.json()
    assert body["user"] == {"email": user.email, "name": user.name, "role": "viewer"}
    me = await client.get("/users", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 403  # autenticado, mas viewer não gerencia usuários

    await session.refresh(user)
    assert user.last_login_at is not None
    log = (await session.scalars(select(AuditLog))).one()
    assert (log.action, log.actor) == ("login", user.email)


async def test_email_is_case_insensitive(client, add_user):
    await add_user(email="dev@example.com")

    _, token = await request_link(client, "  Dev@Example.com ")

    assert token is not None


async def test_unknown_inactive_and_active_emails_get_the_same_answer(client, add_user):
    await add_user(email="ativo@example.com")
    await add_user(email="inativo@example.com", active=False)

    active, active_token = await request_link(client, "ativo@example.com")
    inactive, inactive_token = await request_link(client, "inativo@example.com")
    unknown, unknown_token = await request_link(client, "ninguem@example.com")

    assert active.json() == inactive.json() == unknown.json()
    assert active.status_code == inactive.status_code == unknown.status_code == 200
    assert active_token is not None
    assert inactive_token is None
    assert unknown_token is None


async def test_only_the_token_hash_is_stored(client, add_user, session):
    user = await add_user()

    _, token = await request_link(client, user.email)

    stored = (await session.scalars(select(MagicLinkToken))).one()
    assert stored.token_hash == hashlib.sha256(token.encode()).hexdigest()
    lifetime = stored.expires_at - datetime.now(UTC)
    assert timedelta(minutes=14) < lifetime <= timedelta(minutes=15)


async def test_token_works_only_once(client, add_user):
    user = await add_user()
    _, token = await request_link(client, user.email)

    first = await client.post("/auth/verify", json={"token": token})
    second = await client.post("/auth/verify", json={"token": token})

    assert (first.status_code, second.status_code) == (200, 401)


async def test_expired_token_is_rejected(client, add_user, session):
    user = await add_user()
    _, token = await request_link(client, user.email)
    await session.execute(
        update(MagicLinkToken).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await session.commit()

    response = await client.post("/auth/verify", json={"token": token})

    assert response.status_code == 401


async def test_unknown_token_is_rejected(client):
    response = await client.post("/auth/verify", json={"token": "inventado"})

    assert response.status_code == 401


async def test_user_deactivated_after_requesting_link_cannot_log_in(client, add_user, session):
    user = await add_user()
    _, token = await request_link(client, user.email)
    await session.execute(update(User).values(active=False))
    await session.commit()

    response = await client.post("/auth/verify", json={"token": token})

    assert response.status_code == 401


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer invalido"}, {"Authorization": "Basic abc"}]
)
async def test_protected_route_requires_valid_token(client, headers):
    response = await client.get("/users", headers=headers)

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


async def test_deactivating_user_ends_current_session(client, add_user, auth_headers, session):
    admin = await add_user(role=UserRole.ADMIN)
    headers = auth_headers(admin)
    assert (await client.get("/users", headers=headers)).status_code == 200

    await session.execute(update(User).values(active=False))
    await session.commit()

    assert (await client.get("/users", headers=headers)).status_code == 401


async def test_role_comes_from_database_not_from_old_token(client, add_user, auth_headers, session):
    admin = await add_user(role=UserRole.ADMIN)
    headers = auth_headers(admin)
    await session.execute(update(User).values(role=UserRole.VIEWER))
    await session.commit()

    assert (await client.get("/users", headers=headers)).status_code == 403


async def test_repeated_requests_stop_sending_links_without_revealing_it(client, add_user):
    await add_user()
    await add_user(email="outra@example.com")

    results = [await request_link(client, "dev@example.com") for _ in range(4)]

    assert [token is not None for _, token in results] == [True, True, True, False]
    assert len({response.text for response, _ in results}) == 1
    assert (await request_link(client, "outra@example.com"))[1] is not None


async def test_links_can_be_requested_again_after_the_window(client, add_user, session):
    await add_user()
    for _ in range(4):
        await request_link(client, "dev@example.com")
    await session.execute(
        update(MagicLinkToken).values(created_at=datetime.now(UTC) - timedelta(minutes=16))
    )
    await session.commit()

    assert (await request_link(client, "dev@example.com"))[1] is not None
