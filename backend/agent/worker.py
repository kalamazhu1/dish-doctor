from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from livekit import agents
from livekit.agents import Agent, AgentServer, AgentSession, RunContext, function_tool
from livekit.plugins import openai

from agent.prompt import INSTRUCTIONS
from app.rescue_rules import list_issue_summaries, recommend


load_dotenv(Path.cwd() / ".env", override=False)
load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)


class DishDoctorAgent(Agent):
    def __init__(self) -> None:
        super().__init__(instructions=INSTRUCTIONS)

    @function_tool()
    async def diagnose_dish_problem(
        self,
        context: RunContext,
        issue: str,
        dish_style: str = "",
    ) -> dict[str, Any]:
        """Look up deterministic Dish Doctor guidance before giving rescue advice.

        Use this tool whenever the user says a dish is too salty, too spicy,
        bland, bitter, watery, dry, burnt, broken, too sweet, or too acidic.

        Args:
            issue: The cooking problem to diagnose, such as "too salty" or "broken sauce".
            dish_style: Optional dish context, such as "coconut curry", "broth soup", or "pan sauce".
        """

        try:
            return recommend(issue, dish_style or None)
        except KeyError:
            return {
                "error": f"No deterministic rule found for {issue}.",
                "supported_issues": list_issue_summaries(),
                "fallback": "Ask a clarifying question and keep the advice general.",
            }


server = AgentServer()


@server.rtc_session(agent_name=os.getenv("LIVEKIT_AGENT_NAME", "dish-doctor"))
async def dish_doctor(ctx: agents.JobContext) -> None:
    ctx.log_context_fields = {"room": ctx.room.name}

    session = AgentSession(
        llm=openai.realtime.RealtimeModel(
            voice=os.getenv("OPENAI_REALTIME_VOICE", "coral"),
        )
    )

    await session.start(
        room=ctx.room,
        agent=DishDoctorAgent(),
    )

    await session.generate_reply(
        instructions=(
            "Greet the user as Dish Doctor, then ask this exact drill question: "
            "Your tomato sauce is salty enough, but it tastes flat and dull. "
            "What would you try first, and why?"
        )
    )


if __name__ == "__main__":
    agents.cli.run_app(server)
