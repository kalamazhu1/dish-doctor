import pytest

from app.rescue_rules import find_issue, list_issue_summaries, recommend


def test_lists_core_issues() -> None:
    issue_ids = {issue["id"] for issue in list_issue_summaries()}
    assert {"too_salty", "too_spicy", "broken_emulsion"} <= issue_ids


def test_alias_lookup() -> None:
    assert find_issue("sauce split")["id"] == "broken_emulsion"
    assert find_issue("missing something")["id"] == "bland_or_flat"


def test_recommends_contextual_spicy_fix() -> None:
    result = recommend("too spicy", "coconut curry")
    assert result["issue"]["id"] == "too_spicy"
    assert "coconut milk" in result["primary_fix"]["action"]
    assert "Capsaicin" in result["primary_fix"]["why"]


def test_unknown_issue_raises_key_error() -> None:
    with pytest.raises(KeyError):
        recommend("the plate is too loud")

