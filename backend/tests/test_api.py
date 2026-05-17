from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_public_diagnosis() -> None:
    response = client.post(
        "/api/diagnose",
        json={"issue": "too salty", "dish_style": "broth soup"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["issue"]["id"] == "too_salty"
    assert "unsalted" in body["primary_fix"]["action"].lower()


def test_public_diagnosis_unknown_issue() -> None:
    response = client.post(
        "/api/diagnose",
        json={"issue": "my risotto is haunted", "dish_style": "rice"},
    )
    assert response.status_code == 404

