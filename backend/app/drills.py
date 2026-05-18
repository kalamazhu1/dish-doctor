from __future__ import annotations

import re
from typing import Any, TypedDict


class Drill(TypedDict):
    id: str
    title: str
    question: str
    accepted_terms: dict[str, str]
    distractor_terms: dict[str, str]
    target_concepts: list[str]
    correct_feedback: str
    wrong_feedback: str
    distractor_feedback: str
    wrong_label: str


DRILLS: list[Drill] = [
    {
        "id": "flavor-balance",
        "title": "Flavor Balance Drill",
        "question": "Your tomato sauce is salty enough, but it tastes flat and dull. What would you try first, and why?",
        "accepted_terms": {
            "acid": "acid",
            "acidity": "acid",
            "bright": "brightness",
            "brightness": "brightness",
            "lemon": "lemon juice",
            "lime": "lime juice",
            "vinegar": "vinegar",
            "wine": "wine",
        },
        "distractor_terms": {
            "salt": "more salt",
            "sugar": "sugar",
            "water": "dilution",
            "spice": "spices",
            "pepper": "pepper",
        },
        "target_concepts": ["acid", "brightness"],
        "correct_feedback": "Correct. A small hit of acid, like lemon juice or vinegar, brightens a sauce without making it saltier.",
        "wrong_feedback": "Not quite. The missing move is a small amount of acid, because acidity makes tomato flavor taste brighter and less flat.",
        "distractor_feedback": "Not quite. Since the sauce is already salty enough, reach for acid before adding more salt, sugar, water, or spices.",
        "wrong_label": "Try acid",
    },
    {
        "id": "salty-soup",
        "title": "Dilution Drill",
        "question": "Your soup tastes too salty, but the texture is good. What is the safest first adjustment?",
        "accepted_terms": {
            "dilute": "dilution",
            "dilution": "dilution",
            "water": "unsalted liquid",
            "stock": "unsalted stock",
            "broth": "unsalted broth",
            "unsalted": "unsalted ingredients",
            "potato": "unsalted starch",
            "rice": "unsalted starch",
            "beans": "unsalted bulk",
        },
        "distractor_terms": {
            "salt": "more salt",
            "sugar": "sugar",
            "vinegar": "acid",
            "lemon": "acid",
        },
        "target_concepts": ["dilution", "unsalted ingredients"],
        "correct_feedback": "Correct. Salt cannot be removed, so you reduce its concentration with unsalted liquid or unsalted ingredients.",
        "wrong_feedback": "Not quite. For too much salt, the reliable move is dilution with unsalted liquid or unsalted ingredients.",
        "distractor_feedback": "Not quite. Sugar or acid can distract your palate, but they do not actually fix excess salt.",
        "wrong_label": "Try dilution",
    },
    {
        "id": "broken-vinaigrette",
        "title": "Emulsion Drill",
        "question": "Your vinaigrette keeps separating. What ingredient or technique helps it hold together?",
        "accepted_terms": {
            "mustard": "mustard",
            "honey": "honey",
            "yolk": "egg yolk",
            "egg": "egg yolk",
            "emulsifier": "emulsifier",
            "emulsify": "emulsification",
            "whisk": "whisking",
            "stream": "slow oil stream",
            "slowly": "slow oil stream",
        },
        "distractor_terms": {
            "boil": "boiling",
            "flour": "flour",
            "water": "water",
        },
        "target_concepts": ["emulsifier", "slow mixing"],
        "correct_feedback": "Correct. Mustard, honey, or egg yolk can act as emulsifiers, and slowly whisking in oil helps tiny droplets stay suspended.",
        "wrong_feedback": "Not quite. Think emulsifier plus technique: mustard or honey, then slowly whisk in the oil.",
        "distractor_feedback": "Not quite. Heat or starch is not the main fix for a vinaigrette; it needs an emulsifier and steady mixing.",
        "wrong_label": "Think emulsion",
    },
    {
        "id": "spicy-curry",
        "title": "Heat Control Drill",
        "question": "Your curry is too spicy, but the flavor is good. What type of ingredient helps calm the heat?",
        "accepted_terms": {
            "fat": "fat",
            "dairy": "dairy",
            "coconut": "coconut milk",
            "yogurt": "yogurt",
            "cream": "cream",
            "milk": "milk",
            "butter": "butter",
        },
        "distractor_terms": {
            "water": "water",
            "salt": "salt",
            "pepper": "pepper",
        },
        "target_concepts": ["fat", "dairy or coconut"],
        "correct_feedback": "Correct. Chile heat dissolves well in fat, so coconut milk, yogurt, cream, or another fatty ingredient softens the burn.",
        "wrong_feedback": "Not quite. Reach for fat, dairy, or coconut milk because capsaicin is fat-soluble.",
        "distractor_feedback": "Not quite. Water spreads chile heat around; fat or dairy calms it more effectively.",
        "wrong_label": "Try fat",
    },
    {
        "id": "watery-sauce",
        "title": "Reduction Drill",
        "question": "Your pan sauce tastes good, but it is thin and watery. What should you do before adding more seasoning?",
        "accepted_terms": {
            "reduce": "reduction",
            "reduction": "reduction",
            "simmer": "simmering",
            "boil": "boiling",
            "evaporate": "evaporation",
            "evaporation": "evaporation",
            "uncovered": "uncovered simmer",
        },
        "distractor_terms": {
            "salt": "salt",
            "seasoning": "more seasoning",
            "flour": "flour",
            "cornstarch": "cornstarch",
        },
        "target_concepts": ["reduction", "evaporation"],
        "correct_feedback": "Correct. Simmering uncovered evaporates water, thickens the sauce, and concentrates the flavor you already like.",
        "wrong_feedback": "Not quite. If the flavor is good but the sauce is watery, reduce it uncovered before changing the seasoning.",
        "distractor_feedback": "Not quite. A starch slurry can thicken, but first reduce when the issue is excess water and the flavor is already good.",
        "wrong_label": "Reduce first",
    },
]


def list_drills() -> list[dict[str, str]]:
    return [{"id": drill["id"], "title": drill["title"], "question": drill["question"]} for drill in DRILLS]


def get_drill(drill_id: str) -> Drill:
    for drill in DRILLS:
        if drill["id"] == drill_id:
            return drill
    raise KeyError(f"Unknown drill: {drill_id}")


def _contains_term(answer: str, term: str) -> bool:
    return re.search(rf"\b{re.escape(term)}\b", answer) is not None


def evaluate_drill_answer(drill_id: str, answer: str) -> dict[str, Any]:
    drill = get_drill(drill_id)
    normalized = answer.strip().lower()
    matched = sorted(
        {concept for term, concept in drill["accepted_terms"].items() if _contains_term(normalized, term)}
    )
    distractors = sorted(
        {concept for term, concept in drill["distractor_terms"].items() if _contains_term(normalized, term)}
    )
    correct = bool(matched)

    if correct:
        label = "Correct"
        feedback = drill["correct_feedback"]
    elif distractors:
        label = drill["wrong_label"]
        feedback = drill["distractor_feedback"]
    else:
        label = "Try again"
        feedback = drill["wrong_feedback"]

    return {
        "drill_id": drill["id"],
        "correct": correct,
        "label": label,
        "feedback": feedback,
        "matched_concepts": matched,
        "distractor_concepts": distractors,
        "target_concepts": drill["target_concepts"],
    }


def evaluate_flavor_balance_answer(answer: str) -> dict[str, Any]:
    return evaluate_drill_answer("flavor-balance", answer)
