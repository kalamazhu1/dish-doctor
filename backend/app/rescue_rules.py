from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any


RULES_PATH = Path(__file__).resolve().parents[1] / "data" / "rescue_rules.json"
STOPWORDS = {
    "a",
    "an",
    "and",
    "dish",
    "food",
    "is",
    "it",
    "my",
    "of",
    "the",
    "too",
}


def _normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def _tokens(value: str) -> set[str]:
    return {token for token in _normalize(value).split() if token and token not in STOPWORDS}


@lru_cache
def load_rules() -> dict[str, Any]:
    with RULES_PATH.open("r", encoding="utf-8") as file:
        data = json.load(file)
    return data


def list_issue_summaries() -> list[dict[str, str]]:
    return [
        {
            "id": issue["id"],
            "title": issue["title"],
            "summary": issue["summary"],
        }
        for issue in load_rules()["issues"]
    ]


def find_issue(issue_query: str) -> dict[str, Any]:
    normalized_query = _normalize(issue_query)
    if not normalized_query:
        raise KeyError("empty issue")

    issues = load_rules()["issues"]
    for issue in issues:
        exact_values = [issue["id"], issue["title"], *issue.get("aliases", [])]
        if normalized_query in {_normalize(value) for value in exact_values}:
            return issue

    query_tokens = _tokens(issue_query)
    best_issue: dict[str, Any] | None = None
    best_score = 0
    for issue in issues:
        searchable = " ".join([issue["id"], issue["title"], *issue.get("aliases", [])])
        score = len(query_tokens & _tokens(searchable))
        if score > best_score:
            best_score = score
            best_issue = issue

    if best_issue is not None and best_score > 0:
        return best_issue

    raise KeyError(f"unknown issue: {issue_query}")


def _choose_fix(issue: dict[str, Any], dish_style: str | None) -> dict[str, Any]:
    fixes = issue.get("fixes", [])
    if not fixes:
        raise KeyError(f"issue has no fixes: {issue['id']}")

    if not dish_style:
        return fixes[0]

    style_tokens = _tokens(dish_style)
    best_fix = fixes[0]
    best_score = -1
    for fix in fixes:
        tags = set(fix.get("best_for", []))
        score = len(style_tokens & {_normalize(tag) for tag in tags})
        if score > best_score:
            best_score = score
            best_fix = fix

    return best_fix


def recommend(issue_query: str, dish_style: str | None = None) -> dict[str, Any]:
    issue = find_issue(issue_query)
    primary_fix = _choose_fix(issue, dish_style)
    alternate_fixes = [
        {
            "label": fix["label"],
            "action": fix["action"],
            "why": fix["why"],
        }
        for fix in issue.get("fixes", [])
        if fix["id"] != primary_fix["id"]
    ][:3]

    return {
        "issue": {
            "id": issue["id"],
            "title": issue["title"],
            "summary": issue["summary"],
        },
        "dish_style": dish_style or "",
        "diagnostic_questions": issue["diagnostic_questions"],
        "primary_fix": {
            "label": primary_fix["label"],
            "action": primary_fix["action"],
            "why": primary_fix["why"],
        },
        "alternate_fixes": alternate_fixes,
        "avoid": issue["avoid"],
        "theory": issue["theory"],
        "quiz": issue["quiz"],
    }
