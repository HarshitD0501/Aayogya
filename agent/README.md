# Aayogya Voice Agent (System B)

A non-clinical health **companion** for the Aayogya app: it explains a patient's
prescriptions, lists their current medicines and timings, runs the
drug-interaction check, and shares indicative prices — in Hindi / Hinglish / English
over real-time voice and in-room typed input (`lk.chat`).
It **never diagnoses, prescribes, or changes a dose** (India Telemedicine Practice
Guidelines 2020 §5.4). See `../DESIGN.md` §6.

This folder is **standalone** — it never touches the database directly; the only way it
reaches patient data is the backend HTTP API, using that patient's bearer token
(per-patient isolation, design §11).

## Architecture

```text
          prompt.py / followup_prompt.py  (SYSTEM_PROMPT — rules & persona)
          backend_client.py               (per-patient tools → backend HTTP API)
                                 │
                           voice.py (LiveKit)
   WebRTC/SIP Audio + lk.chat → Deepgram STT → Gemini → Murf TTS + lk.transcription
```

- `prompt.py` / `followup_prompt.py` — system prompts for browser calls and outbound follow-ups.
- `backend_client.py` — per-patient `BackendClient`; `get_profile / get_medicines / check_interactions / list_reports / request_reschedule` map 1:1 to backend endpoints.
- `voice.py` — LiveKit Agents worker (cascading STT→LLM→TTS + VAD + BVC + `lk.chat` text input).

## Setup

```bash
cd Aayogya/agent
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env      # fill in the keys
```

Keys needed: `GOOGLE_API_KEY` (Gemini), `DEEPGRAM_API_KEY`, `MURF_API_KEY`, and
`LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` for LiveKit. The backend
(System A) must be running at `AAYOGYA_BACKEND_URL` (default `http://localhost:8000`).

## Run

```bash
# Voice agent worker (browser LiveKit rooms + outbound SIP calls)
python voice.py start
```

**Auth.** The backend `/api/voice/token` endpoint mints a LiveKit room-join token
carrying `{"backend_token": "<token>"}` in metadata and explicit `RoomAgentDispatch`
targeting `aayogya-telephony`. Every tool call runs as that patient and the backend
enforces isolation. For headless local runs without a UI, set `AAYOGYA_DEMO_*`.

## Test

```bash
python test_agent.py
python test_followup.py
python -m unittest tests/test_voice_session.py -v
```
