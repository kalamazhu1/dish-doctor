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
  |  start session, quick diagnoses, transcript sync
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

The backend owns session management, token generation, SQLite persistence, and deterministic cooking logic. The LiveKit agent owns the real-time spoken tutoring experience. The frontend joins the room, publishes microphone audio, renders remote audio, shows transcript segments, and exposes quick diagnosis buttons for reliable demos.

## Key Decisions

- **Structured rescue rules instead of pure prompting:** dish rescue advice comes from `backend/data/rescue_rules.json`. The LLM can speak naturally, but the actual fixes are predictable and testable.
- **Explicit LiveKit agent dispatch:** the backend includes the `dish-doctor` agent in the room token, so each new session starts the correct worker.
- **SQLite for the take-home:** local persistence keeps setup small while still allowing session history, transcripts, diagnoses, and summaries.
- **Quick diagnosis buttons:** voice is primary, but buttons make the core product testable even if the browser or microphone setup is flaky.
- **OpenAI Realtime via LiveKit Agents:** this keeps the voice loop small and avoids hand-rolling speech-to-text, turn detection, and text-to-speech glue.

## Scaling To 10,000 Concurrent Sessions

I would separate the API, agent workers, and frontend into independently scaled services. SQLite would move to Postgres, ephemeral room/session state would move to Redis, and summaries would be generated through a queue. LiveKit agent workers would autoscale based on active rooms and dispatch latency. I would also add structured observability for token creation, room joins, agent startup failures, realtime latency, model errors, and per-session cost.

## Tests

```bash
source backend/.venv/bin/activate
PYTHONPATH=backend pytest backend/tests
```

The included tests cover the deterministic rescue rule engine and public diagnosis API. End-to-end voice testing requires valid LiveKit and OpenAI credentials in `.env`.

