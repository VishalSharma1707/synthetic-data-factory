import io
import json
import zipfile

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


def test_generates_a_zip_and_explains_bad_rules(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "right")
    headers = {"X-Service-Token": "right"}
    column = {"name": "id", "dataType": "INTEGER", "primaryKey": True, "rules": {}}
    body = {"schema": {"tables": [{"name": "t", "columns": [column]}]}, "rowCounts": {"t": 3}, "seed": 1}
    assert client.post("/v1/generate/rules", json=body).status_code == 401
    response = client.post("/v1/generate/rules", json=body, headers=headers)
    assert response.status_code == 200 and response.content[:2] == b"PK"

    column["rules"] = {"max": 2}
    response = client.post("/v1/generate/rules", json=body, headers=headers)
    assert response.status_code == 422 and "t.id" in response.json()["detail"]


def test_generates_from_a_sample(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "right")
    columns = [{"name": "id", "dataType": "INTEGER", "primaryKey": True}, {"name": "size", "dataType": "INTEGER"}]
    request = {"schema": {"tables": [{"name": "t", "columns": columns}]}, "rowCounts": {"t": 50}, "seed": 1}

    def send(rows, token="right"):
        content = io.BytesIO()
        with zipfile.ZipFile(content, "w") as archive:
            archive.writestr("request.json", json.dumps(request))
            archive.writestr("t.csv", "id,size\n" + "".join(f"{i},{i * 37 % 1000}\n" for i in range(rows)))
        headers = {"X-Service-Token": token, "Content-Type": "application/zip"}
        return client.post("/v1/generate/model", content=content.getvalue(), headers=headers)

    assert send(400, token="wrong").status_code == 401
    response = send(400)
    assert response.status_code == 200
    assert len(zipfile.ZipFile(io.BytesIO(response.content)).read("t.csv").splitlines()) == 51
    assert send(20).status_code == 422
    headers = {"X-Service-Token": "right", "Content-Type": "application/zip"}
    assert client.post("/v1/generate/model", content=b"not a zip", headers=headers).status_code == 400

    made = send(400).content
    both = io.BytesIO()
    with zipfile.ZipFile(both, "w") as archive:
        archive.writestr("request.json", json.dumps(request))
        archive.writestr("t.csv", "id,size\n" + "".join(f"{i},{i * 37 % 1000}\n" for i in range(400)))
        archive.writestr("synthetic.zip", made)
    reports = client.post("/v1/evaluate", content=both.getvalue(), headers=headers)
    assert reports.status_code == 200 and set(reports.json()) == {"utility", "privacy"}
    assert client.post("/v1/evaluate", content=made, headers=headers).status_code == 400
    assert client.post("/v1/evaluate", content=both.getvalue()).status_code == 401
