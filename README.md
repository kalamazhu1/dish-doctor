# Dish Doctor

Dish Doctor is a real-time voice AI cooking tutor built with LiveKit. It helps home cooks rescue dishes that are too salty, too spicy, bland, broken, watery, dry, bitter, or otherwise off balance, while teaching the food science behind each fix.

The product is intentionally not a recipe generator. It is for the moment when you are already cooking, your hands are busy, and you need a calm coach to help you reason through what went wrong.

## Run With Docker

1. Create a LiveKit Cloud project at <https://cloud.livekit.io>.
2. Copy `.env.example` to `.env` and fill in the LiveKit and OpenAI values.
3. Start the app:

```bash
docker compose up --build
```

Open the frontend at `http://localhost:5173`.

The backend API is available at `http://localhost:8000`, including interactive docs at `http://localhost:8000/docs`.

All secrets and runtime configuration are read from the root `.env` file. Use `.env.example` as the template.

## How To Use

1. Open the frontend.
2. Press `Start call` to join the LiveKit room and start the realtime tutor.
3. Use `Answer by voice` to answer the visible cooking drill.
4. Press `Stop and check` when you finish speaking.
5. Correct answers automatically advance to the next problem. Wrong answers stay on the same problem and show feedback so you can retry.
6. Press `End call` only when you want to hang up the LiveKit session.

## Local Development

Use three terminals from the repo root.

```bash
cp .env.example .env
```

Backend:

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
PYTHONPATH=backend uvicorn app.main:app --reload --port 8000
```

Agent:

```bash
source backend/.venv/bin/activate
PYTHONPATH=backend python -m agent.worker dev
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

## Architecture

```text
React frontend
  |  start call, publish microphone, render remote tutor audio
  |  show current food-theory drill and live mic activity
  v
FastAPI backend
  |  LiveKit token with explicit agent dispatch
  |  SQLite session, message, diagnosis storage
  |  deterministic rescue-rule lookup
  v
LiveKit room  <----  Dish Doctor LiveKit agent
                      | OpenAI realtime voice model
                      | function tool calls into rescue rules
                      v
                    structured cooking guidance
```

The backend owns session management, token generation, SQLite persistence, and deterministic cooking logic. The LiveKit agent owns the real-time spoken tutoring experience. The frontend is deliberately minimal: it joins the room, explicitly publishes microphone audio, renders remote tutor audio, shows the current drill, and displays a microphone meter so users can verify their voice is being captured.

The drill flow also has a deterministic answer check. The user can answer by voice in the browser, the frontend transcribes that short answer with the browser speech recognition API, and the backend evaluates the transcript against the expected cooking concept. Correct answers advance to the next cooking problem; wrong answers keep the same problem active with targeted feedback for another try. This is separate from the LiveKit realtime tutor: `End call` only hangs up the room.

## Key Decisions

- **Structured rescue rules instead of pure prompting:** dish rescue advice comes from `backend/data/rescue_rules.json`. The LLM can speak naturally, but the actual fixes are predictable and testable.
- **Explicit LiveKit agent dispatch:** the backend includes the `dish-doctor` agent in the room token, so each new session starts the correct worker.
- **SQLite for the take-home:** local persistence keeps setup small while still allowing sessions, diagnoses, and summaries.
- **Voice-led UI:** the screen focuses on one cooking question and call state. The tutor performs the interaction by voice, while the UI provides only the context and microphone feedback needed for confidence.
- **Explicit answer check for demos:** LiveKit realtime audio should be processed continuously by the agent, but the drill includes a separate voice answer checker so the core tutoring loop is deterministic and easy to verify. The drill deck is backend-owned so new food-theory problems can be added without changing UI logic.
- **OpenAI Realtime via LiveKit Agents:** this keeps the voice loop small and avoids hand-rolling speech-to-text, turn detection, and text-to-speech glue.

## Scaling To 10,000 Concurrent Sessions

I would separate the API, agent workers, and frontend into independently scaled services. SQLite would move to Postgres, ephemeral room/session state would move to Redis, and summaries would be generated through a queue. LiveKit agent workers would autoscale based on active rooms and dispatch latency. I would also add structured observability for token creation, room joins, agent startup failures, realtime latency, model errors, and per-session cost.

## Tests

```bash
source backend/.venv/bin/activate
PYTHONPATH=backend pytest backend/tests
```

The included tests cover the deterministic rescue rule engine and public diagnosis API. End-to-end voice testing requires valid LiveKit and OpenAI credentials in `.env`.

## Troubleshooting

- If the mic bar moves but the tutor never responds, check that `OPENAI_API_KEY` in `.env` is a valid key for the OpenAI Realtime API, then restart the agent process.
- `End call` is hangup only. Use the answer-check control to transcribe and grade the current drill answer.
- Browser speech recognition is best supported in Chrome.
- If the page says LiveKit is not configured, confirm `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` are set in the root `.env`.
