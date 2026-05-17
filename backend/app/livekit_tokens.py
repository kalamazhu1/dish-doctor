from __future__ import annotations

import json
from typing import Any

from livekit import api

from app.config import Settings, get_settings


def create_room_token(
    *,
    room_name: str,
    identity: str,
    name: str,
    metadata: dict[str, Any],
    settings: Settings | None = None,
) -> str:
    settings = settings or get_settings()
    if not settings.livekit_configured:
        raise ValueError(
            "LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET must be configured"
        )

    token = (
        api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(identity)
        .with_name(name)
        .with_grants(
            api.VideoGrants(
                room_join=True,
                room=room_name,
                can_publish=True,
                can_subscribe=True,
            )
        )
        .with_room_config(
            api.RoomConfiguration(
                agents=[
                    api.RoomAgentDispatch(
                        agent_name=settings.livekit_agent_name,
                        metadata=json.dumps(metadata),
                    )
                ]
            )
        )
        .to_jwt()
    )
    return token

