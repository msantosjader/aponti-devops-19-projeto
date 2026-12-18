from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_provision_invalid_provider():
    response = client.post(
        "/api/v1/provision", json={"prompt": "Quero um servidor", "provider": "invalid"}
    )
    assert response.status_code == 422
