from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.config import Settings, get_settings


def utc_now() -> str:
    return datetime.now(UTC).isoformat()


def database_path(settings: Settings | None = None) -> Path:
    settings = settings or get_settings()
    url = settings.database_url
    if not url.startswith("sqlite:///"):
        raise ValueError("Only sqlite:/// DATABASE_URL values are supported by this demo")

    raw_path = url.removeprefix("sqlite:///")
    path = Path(raw_path)
    if not path.is_absolute():
        path = Path.cwd() / path
    return path


def connect(settings: Settings | None = None) -> sqlite3.Connection:
    path = database_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    return connection


def init_db(settings: Settings | None = None) -> None:
    with connect(settings) as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                room_name TEXT NOT NULL,
                participant_identity TEXT NOT NULL,
                created_at TEXT NOT NULL,
                ended_at TEXT,
                summary TEXT
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(session_id) REFERENCES sessions(id)
            );

            CREATE TABLE IF NOT EXISTS diagnoses (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                issue_id TEXT NOT NULL,
                dish_style TEXT,
                recommendation_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(session_id) REFERENCES sessions(id)
            );
            """
        )


def create_session(
    room_name: str,
    participant_identity: str,
    session_id: str | None = None,
) -> dict[str, Any]:
    session_id = session_id or str(uuid.uuid4())
    created_at = utc_now()
    with connect() as connection:
        connection.execute(
            """
            INSERT INTO sessions (id, room_name, participant_identity, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (session_id, room_name, participant_identity, created_at),
        )
    return {
        "id": session_id,
        "room_name": room_name,
        "participant_identity": participant_identity,
        "created_at": created_at,
        "ended_at": None,
        "summary": None,
    }


def get_session(session_id: str) -> dict[str, Any] | None:
    with connect() as connection:
        row = connection.execute(
            "SELECT * FROM sessions WHERE id = ?",
            (session_id,),
        ).fetchone()
    return dict(row) if row else None


def list_sessions(limit: int = 20) -> list[dict[str, Any]]:
    with connect() as connection:
        rows = connection.execute(
            """
            SELECT * FROM sessions
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def add_message(session_id: str, role: str, content: str) -> dict[str, Any]:
    message = {
        "id": str(uuid.uuid4()),
        "session_id": session_id,
        "role": role,
        "content": content,
        "created_at": utc_now(),
    }
    with connect() as connection:
        connection.execute(
            """
            INSERT INTO messages (id, session_id, role, content, created_at)
            VALUES (:id, :session_id, :role, :content, :created_at)
            """,
            message,
        )
    return message


def list_messages(session_id: str) -> list[dict[str, Any]]:
    with connect() as connection:
        rows = connection.execute(
            """
            SELECT * FROM messages
            WHERE session_id = ?
            ORDER BY created_at ASC
            """,
            (session_id,),
        ).fetchall()
    return [dict(row) for row in rows]


def add_diagnosis(
    session_id: str,
    issue_id: str,
    dish_style: str,
    recommendation: dict[str, Any],
) -> dict[str, Any]:
    diagnosis = {
        "id": str(uuid.uuid4()),
        "session_id": session_id,
        "issue_id": issue_id,
        "dish_style": dish_style,
        "recommendation_json": json.dumps(recommendation),
        "created_at": utc_now(),
    }
    with connect() as connection:
        connection.execute(
            """
            INSERT INTO diagnoses (
                id, session_id, issue_id, dish_style, recommendation_json, created_at
            )
            VALUES (
                :id, :session_id, :issue_id, :dish_style, :recommendation_json, :created_at
            )
            """,
            diagnosis,
        )
    return diagnosis


def list_diagnoses(session_id: str) -> list[dict[str, Any]]:
    with connect() as connection:
        rows = connection.execute(
            """
            SELECT * FROM diagnoses
            WHERE session_id = ?
            ORDER BY created_at ASC
            """,
            (session_id,),
        ).fetchall()
    diagnoses = []
    for row in rows:
        item = dict(row)
        item["recommendation"] = json.loads(item.pop("recommendation_json"))
        diagnoses.append(item)
    return diagnoses


def finish_session(session_id: str) -> dict[str, Any]:
    diagnoses = list_diagnoses(session_id)
    messages = list_messages(session_id)

    if diagnoses:
        titles = [item["recommendation"]["issue"]["title"] for item in diagnoses]
        focus = ", ".join(dict.fromkeys(titles))
        summary = f"Covered {focus}. Next practice: name the imbalance before adding ingredients."
    elif messages:
        summary = "Voice session completed. No structured diagnosis was logged."
    else:
        summary = "Session ended before a transcript or diagnosis was captured."

    ended_at = utc_now()
    with connect() as connection:
        connection.execute(
            """
            UPDATE sessions
            SET ended_at = ?, summary = ?
            WHERE id = ?
            """,
            (ended_at, summary, session_id),
        )
    session = get_session(session_id)
    if session is None:
        raise KeyError(session_id)
    return session
