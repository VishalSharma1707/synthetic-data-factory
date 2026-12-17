import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_is_open():
    assert client.get("/health").json() == {"status": "UP"}


@pytest.mark.parametrize("headers", [{}, {"X-Service-Token": "wrong"}])
def test_rejects_bad_token(monkeypatch, headers):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "right")
    assert client.get("/v1/engines", headers=headers).status_code == 401


def test_rejects_everything_when_secret_is_unset(monkeypatch):
    monkeypatch.delenv("AI_SERVICE_TOKEN", raising=False)
    assert client.get("/v1/engines", headers={"X-Service-Token": ""}).status_code == 401


def test_accepts_right_token(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "right")
    assert client.get("/v1/engines", headers={"X-Service-Token": "right"}).status_code == 200
