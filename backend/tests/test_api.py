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


def test_flavor_balance_drill_accepts_acid_answer() -> None:
    response = client.post(
        "/api/drills/flavor-balance/evaluate",
        json={"answer": "I would add a squeeze of lemon because acid makes it brighter."},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["correct"] is True
    assert body["drill_id"] == "flavor-balance"
    assert "acid" in body["target_concepts"]


def test_flavor_balance_drill_rejects_more_salt() -> None:
    response = client.post(
        "/api/drills/flavor-balance/evaluate",
        json={"answer": "I would add more salt and pepper."},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["correct"] is False
    assert body["label"] == "Try acid"


def test_drill_deck_lists_multiple_questions() -> None:
    response = client.get("/api/drills")
    assert response.status_code == 200
    body = response.json()
    drill_ids = {drill["id"] for drill in body}
    assert {"flavor-balance", "salty-soup", "broken-vinaigrette"} <= drill_ids


def test_spicy_curry_drill_accepts_fat_answer() -> None:
    response = client.post(
        "/api/drills/spicy-curry/evaluate",
        json={"answer": "I would add coconut milk because the fat calms the heat."},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["correct"] is True
    assert body["drill_id"] == "spicy-curry"
