from __future__ import annotations

import re
from typing import Any


ACID_TERMS = {
    "acid": "acid",
    "acidity": "acid",
    "bright": "brightness",
    "brightness": "brightness",
    "lemon": "lemon juice",
    "lime": "lime juice",
    "vinegar": "vinegar",
    "wine": "wine",
    "tomato paste": "tomato intensity",
}

DISTRACTOR_TERMS = {
    "salt": "more salt",
    "sugar": "sugar",
    "water": "dilution",
    "spice": "spices",
    "pepper": "pepper",
}


def _contains_term(answer: str, term: str) -> bool:
    return re.search(rf"\b{re.escape(term)}\b", answer) is not None


def evaluate_flavor_balance_answer(answer: str) -> dict[str, Any]:
    normalized = answer.strip().lower()
    matched = sorted({concept for term, concept in ACID_TERMS.items() if _contains_term(normalized, term)})
    distractors = sorted({concept for term, concept in DISTRACTOR_TERMS.items() if _contains_term(normalized, term)})
    correct = bool(matched)

    if correct:
        feedback = (
            "Correct. A small hit of acid, like lemon juice or vinegar, brightens a sauce "
            "without making it saltier."
        )
        label = "Correct"
    elif distractors:
        feedback = (
            "Not quite. Since the sauce is already salty enough, reach for acid before "
            "adding more salt, sugar, water, or spices."
        )
        label = "Try acid"
    else:
        feedback = (
            "Not quite. The missing move is a small amount of acid, because acidity makes "
            "tomato flavor taste brighter and less flat."
        )
        label = "Try again"

    return {
        "correct": correct,
        "label": label,
        "feedback": feedback,
        "matched_concepts": matched,
        "distractor_concepts": distractors,
        "target_concepts": ["acid", "brightness"],
    }
