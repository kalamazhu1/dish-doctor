from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app import db
from app.config import get_settings
from app.drills import evaluate_drill_answer, list_drills
from app.livekit_tokens import create_room_token
from app.rescue_rules import list_issue_summaries, recommend


settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    yield


app = FastAPI(
    title="Dish Doctor API",
    description="Session, token, and deterministic cooking rescue API.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CreateSessionRequest(BaseModel):
    cook_name: str = Field(default="Home Cook", max_length=80)


class CreateSessionResponse(BaseModel):
    session_id: str
    room_name: str
    participant_identity: str
    livekit_url: str
    token: str


class MessageRequest(BaseModel):
    role: str = Field(pattern="^(user|assistant|system)$")
    content: str = Field(min_length=1, max_length=4000)


class DiagnoseRequest(BaseModel):
    issue: str = Field(min_length=1, max_length=120)
    dish_style: str = Field(default="", max_length=160)


class DrillSummary(BaseModel):
    id: str
    title: str
    question: str


class DrillEvaluateRequest(BaseModel):
    answer: str = Field(min_length=1, max_length=1200)


class DrillEvaluateResponse(BaseModel):
    drill_id: str
    correct: bool
    label: str
    feedback: str
    matched_concepts: list[str]
    distractor_concepts: list[str]
    target_concepts: list[str]


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "livekit_configured": settings.livekit_configured,
        "agent_name": settings.livekit_agent_name,
    }


@app.get("/api/rules")
def rules() -> list[dict[str, str]]:
    return list_issue_summaries()


@app.get("/api/rules/{issue}")
def rule(issue: str) -> dict[str, Any]:
    try:
        return recommend(issue)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/diagnose")
def diagnose_without_session(request: DiagnoseRequest) -> dict[str, Any]:
    try:
        return recommend(request.issue, request.dish_style or None)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/drills", response_model=list[DrillSummary])
def drills() -> list[dict[str, str]]:
    return list_drills()


@app.post("/api/drills/{drill_id}/evaluate", response_model=DrillEvaluateResponse)
def evaluate_drill(drill_id: str, request: DrillEvaluateRequest) -> dict[str, Any]:
    try:
        return evaluate_drill_answer(drill_id, request.answer)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/sessions", response_model=CreateSessionResponse)
def create_session(request: CreateSessionRequest) -> CreateSessionResponse:
    suffix = uuid.uuid4().hex[:10]
    session_id = str(uuid.uuid4())
    room_name = f"dish-doctor-{suffix}"
    identity = f"cook-{suffix}"
    metadata = {
        "session_id": session_id,
        "cook_name": request.cook_name,
    }

    try:
        token = create_room_token(
            room_name=room_name,
            identity=identity,
            name=request.cook_name,
            metadata=metadata,
        )
    except ValueError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    db.create_session(
        room_name=room_name,
        participant_identity=identity,
        session_id=session_id,
    )

    return CreateSessionResponse(
        session_id=session_id,
        room_name=room_name,
        participant_identity=identity,
        livekit_url=settings.livekit_url,
        token=token,
    )


@app.get("/api/sessions")
def sessions() -> list[dict[str, Any]]:
    return db.list_sessions()


@app.get("/api/sessions/{session_id}")
def session_detail(session_id: str) -> dict[str, Any]:
    session = db.get_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="session not found")
    return {
        **session,
        "messages": db.list_messages(session_id),
        "diagnoses": db.list_diagnoses(session_id),
    }


@app.post("/api/sessions/{session_id}/messages")
def add_message(session_id: str, request: MessageRequest) -> dict[str, Any]:
    if db.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="session not found")
    return db.add_message(session_id, request.role, request.content)


@app.post("/api/sessions/{session_id}/diagnose")
def diagnose_session(session_id: str, request: DiagnoseRequest) -> dict[str, Any]:
    if db.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="session not found")

    try:
        recommendation = recommend(request.issue, request.dish_style or None)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    db.add_diagnosis(
        session_id=session_id,
        issue_id=recommendation["issue"]["id"],
        dish_style=request.dish_style,
        recommendation=recommendation,
    )
    return recommendation


@app.post("/api/sessions/{session_id}/end")
def end_session(session_id: str) -> dict[str, Any]:
    if db.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="session not found")
    return db.finish_session(session_id)
