import pytest
from sqlalchemy import select

from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog

NEW_USER = {"name": "Bia", "email": "Bia@Example.com", "role": "developer"}


@pytest.fixture
async def admin(add_user):
    return await add_user(email="admin@example.com", role=UserRole.ADMIN)


@pytest.fixture
def admin_headers(admin, auth_headers):
    return auth_headers(admin)


@pytest.mark.parametrize("role", [UserRole.DEVELOPER, UserRole.VIEWER])
async def test_only_admin_manages_users(client, add_user, auth_headers, role):
    user = await add_user(role=role)
    headers = auth_headers(user)

    responses = [
        await client.get("/users", headers=headers),
        await client.post("/users", headers=headers, json=NEW_USER),
        await client.patch(f"/users/{user.id}", headers=headers, json={"role": "admin"}),
    ]

    assert [response.status_code for response in responses] == [403, 403, 403]


async def test_admin_creates_user(client, admin, admin_headers, session):
    response = await client.post("/users", headers=admin_headers, json=NEW_USER)

    assert response.status_code == 201
    body = response.json()
    assert body.pop("id")
    assert body == {
        "name": "Bia",
        "email": "bia@example.com",
        "role": "developer",
        "active": True,
        "lastLoginAt": None,
    }
    log = (await session.scalars(select(AuditLog))).one()
    assert (log.action, log.actor, log.target) == ("user_create", admin.email, "bia@example.com")


async def test_admin_lists_users(client, add_user, admin_headers):
    await add_user(email="bia@example.com")

    response = await client.get("/users", headers=admin_headers)

    assert {user["email"] for user in response.json()} == {"admin@example.com", "bia@example.com"}


async def test_duplicated_email_is_a_conflict(client, admin_headers):
    await client.post("/users", headers=admin_headers, json=NEW_USER)

    response = await client.post("/users", headers=admin_headers, json=NEW_USER)

    assert response.status_code == 409


@pytest.mark.parametrize(
    "change", [{"email": "sem-arroba"}, {"role": "root"}, {"name": "   "}, {"name": "x" * 121}]
)
async def test_invalid_user_is_rejected(client, admin_headers, change):
    response = await client.post("/users", headers=admin_headers, json=NEW_USER | change)

    assert response.status_code == 422


async def test_admin_changes_role_and_access(client, admin, add_user, admin_headers, session):
    user = await add_user()

    response = await client.patch(
        f"/users/{user.id}", headers=admin_headers, json={"role": "viewer", "active": False}
    )

    assert response.status_code == 200
    assert (response.json()["role"], response.json()["active"]) == ("viewer", False)
    log = (await session.scalars(select(AuditLog))).one()
    assert (log.action, log.actor, log.target) == ("user_update", admin.email, user.email)


async def test_partial_update_keeps_other_fields(client, add_user, admin_headers):
    user = await add_user(role=UserRole.VIEWER)

    response = await client.patch(
        f"/users/{user.id}", headers=admin_headers, json={"active": False}
    )

    assert (response.json()["role"], response.json()["active"]) == ("viewer", False)


async def test_updating_unknown_user_returns_404(client, admin_headers):
    response = await client.patch(
        "/users/nao-existe", headers=admin_headers, json={"active": False}
    )

    assert response.status_code == 404


@pytest.mark.parametrize("change", [{"role": "viewer"}, {"active": False}])
async def test_admin_cannot_lock_themselves_out(client, admin, admin_headers, change):
    response = await client.patch(f"/users/{admin.id}", headers=admin_headers, json=change)

    assert response.status_code == 409
    assert (await client.get("/users", headers=admin_headers)).status_code == 200
