import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app

FRONTEND_ORIGIN = settings.frontend_url.rstrip("/")


def preflight(origin: str, method: str = "POST"):
    return TestClient(app).options(
        "/api/v1/auth/verify",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )


@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "PATCH", "DELETE"])
def test_frontend_can_call_the_api(method):
    response = preflight(FRONTEND_ORIGIN, method)

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == FRONTEND_ORIGIN


def test_other_sites_cannot_call_the_api():
    response = preflight("https://site-malicioso.example")

    assert "access-control-allow-origin" not in response.headers
