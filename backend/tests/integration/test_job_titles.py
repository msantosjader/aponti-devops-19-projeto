import pytest
from sqlalchemy import select

from app.domain.enums import UserRole
from app.infrastructure.db.models import AuditLog


@pytest.fixture
async def admin(add_user):
    return await add_user(email="admin@example.com", role=UserRole.ADMIN)


@pytest.fixture
def headers(admin, auth_headers):
    return auth_headers(admin)


@pytest.fixture
def create_title(client, headers):
    async def _create_title(name="Analista de Suporte", description="Atende clientes"):
        body = {"name": name, "description": description}
        return await client.post("/job-titles", headers=headers, json=body)

    return _create_title


@pytest.mark.parametrize("role", [UserRole.DEVELOPER, UserRole.VIEWER])
async def test_only_admin_manages_job_titles(client, add_user, auth_headers, role):
    headers = auth_headers(await add_user(role=role))

    responses = [
        await client.get("/job-titles", headers=headers),
        await client.post("/job-titles", headers=headers, json={"name": "X"}),
        await client.patch("/job-titles/1", headers=headers, json={"name": "X"}),
        await client.delete("/job-titles/1", headers=headers),
    ]

    assert [response.status_code for response in responses] == [403] * 4


async def test_admin_creates_job_title(create_title, admin, session):
    response = await create_title()

    assert response.status_code == 201
    body = response.json()
    assert body.pop("id")
    assert body == {"name": "Analista de Suporte", "description": "Atende clientes"}
    log = (await session.scalars(select(AuditLog))).one()
    assert (log.action, log.actor, log.target) == (
        "job_title_create",
        admin.email,
        "Analista de Suporte",
    )


async def test_job_titles_are_listed_by_name(client, headers, create_title):
    await create_title("Suporte")
    await create_title("Desenvolvimento")

    response = await client.get("/job-titles", headers=headers)

    assert [title["name"] for title in response.json()] == ["Desenvolvimento", "Suporte"]


async def test_duplicated_name_is_a_conflict(create_title):
    await create_title("Suporte")

    assert (await create_title(" Suporte ")).status_code == 409


async def test_blank_name_is_rejected(create_title):
    assert (await create_title("   ")).status_code == 422


async def test_admin_updates_job_title(client, headers, create_title):
    title = (await create_title()).json()

    response = await client.patch(
        f"/job-titles/{title['id']}", headers=headers, json={"name": "Analista Pleno"}
    )

    assert response.status_code == 200
    assert response.json() == title | {"name": "Analista Pleno"}


async def test_renaming_to_existing_name_is_a_conflict(client, headers, create_title):
    await create_title("Suporte")
    title = (await create_title("Desenvolvimento")).json()

    response = await client.patch(
        f"/job-titles/{title['id']}", headers=headers, json={"name": "Suporte"}
    )

    assert response.status_code == 409


async def test_admin_deletes_unused_job_title(client, headers, create_title):
    title = (await create_title()).json()

    response = await client.delete(f"/job-titles/{title['id']}", headers=headers)

    assert response.status_code == 204
    assert (await client.get("/job-titles", headers=headers)).json() == []


async def test_job_title_in_use_cannot_be_deleted(client, headers, create_title):
    title = (await create_title()).json()
    await client.post(
        "/users",
        headers=headers,
        json={"name": "Bia", "email": "bia@example.com", "jobTitleId": title["id"]},
    )

    response = await client.delete(f"/job-titles/{title['id']}", headers=headers)

    assert response.status_code == 409
    assert len((await client.get("/job-titles", headers=headers)).json()) == 1


async def test_unknown_job_title_returns_404(client, headers):
    updated = await client.patch("/job-titles/nao-existe", headers=headers, json={"name": "X"})
    deleted = await client.delete("/job-titles/nao-existe", headers=headers)

    assert (updated.status_code, deleted.status_code) == (404, 404)
