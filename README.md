# MediVoice AI: Voice AI Doctor Appointment Assistant

A voice receptionist that checks doctor availability, books appointments and cancels them in a natural spoken conversation. A clinic dashboard shows the results live.

| Layer | Tech |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Radix (shadcn-style), Motion, OGL orb, `@pipecat-ai/client-js` + WebSocket transport |
| Backend | Python 3.11+, FastAPI, Pipecat 1.17, SQLAlchemy 2, SQLite |
| Voice | ElevenLabs Realtime STT (Scribe) → Google Gemini (function calling) → ElevenLabs TTS, Silero VAD |

> **Verification status.** Everything below was tested with mocks and a real SQLite database. No ElevenLabs or Gemini keys were available while building this, so **live speech recognition, Gemini responses and speech synthesis have not been run end to end.** The integrations use the real Pipecat service classes, not simulations. Run `python backend/scripts/verify_live.py` with your keys to check them (see [Verifying the live integrations](#verifying-the-live-integrations)).

---

## 1. Architecture

```
Browser (React)                                   Backend (FastAPI, :8000)
───────────────                                   ─────────────────────────
Dashboard pages ── REST /api/* ─────────────────▶ app/api/routes.py ─┐
                                                                     ├─▶ app/services/clinic.py ─▶ SQLite
Call UI (Pipecat client) ── WebSocket /ws ──────▶ app/voice/pipeline.py│   (one rule set for REST + voice)
   mic PCM ▶ protobuf frames                         │                 │
   ◀ bot audio, transcripts, RTVI events             ▼                 │
                                              transport.input()        │
                                              ▶ ElevenLabs Realtime STT│
                                              ▶ user aggregator (Silero VAD, turn detection)
                                              ▶ Gemini LLM ── function calls ─▶ app/agent/tools.py ─┘
                                              ▶ ElevenLabs TTS
                                              ▶ transport.output() ▶ browser speaker
                                              ▶ assistant aggregator ▶ transcript → SQLite
```

See [docs/PIPELINE.md](docs/PIPELINE.md) for a short description of how the pipeline works.

## 2. Repository layout

```
MediVoice-AI/
├─ frontend/                    React + TypeScript (Vite)
│  ├─ public/                   favicon
│  ├─ src/
│  │  ├─ assets/                static assets imported by components
│  │  ├─ components/            ui/ (Radix primitives + OGL orb), dashboard/, voice/, doctors/,
│  │  │                         appointments/, calls/, shared/
│  │  ├─ layouts/               DashboardLayout, Sidebar, Header, HelpDialog, nav
│  │  ├─ pages/                 Dashboard, Assistant, Doctors, Appointments, CallHistory, Settings
│  │  ├─ hooks/                 useVoiceCall, useDoctors, useAppointments
│  │  ├─ services/              api.ts (REST + demo store), voice.ts (Pipecat client), demoAgent.ts
│  │  ├─ context/               AppContext (data, settings), VoiceContext (call session)
│  │  ├─ utils/                 utils.ts, config.ts (env), router.tsx (hash router)
│  │  ├─ styles/                globals.css (Tailwind v4 theme)
│  │  ├─ types/  data/          shared TS types, demo-mode mock data
│  │  ├─ __tests__/             Vitest unit tests
│  │  ├─ App.tsx  main.tsx
│  ├─ index.html  package.json  package-lock.json  vite.config.ts  tsconfig*.json
│  └─ .env.example  .env.development
├─ backend/
│  ├─ app/
│  │  ├─ agent/                 prompts.py, session.py, tools.py (Gemini function calling)
│  │  ├─ voice/pipeline.py      Pipecat pipeline (STT → Gemini → TTS)
│  │  ├─ routes/                routes.py (REST /api), serializers.py
│  │  ├─ services/clinic.py     booking / cancel / availability rules
│  │  ├─ data/                  SQLite database (medivoice.db, created on first start)
│  │  ├─ config.py database.py models.py schemas.py seed.py errors.py phone.py clock.py
│  │  └─ main.py                FastAPI app, CORS, /ws voice endpoint
│  ├─ tests/                    pytest suite
│  ├─ scripts/verify_live.py    real Gemini / ElevenLabs checks
│  ├─ requirements.txt  requirements-dev.txt  pytest.ini  .env.example
├─ docs/                        PIPELINE.md, DEMO_SCRIPT.md, INTEGRATION.md
├─ e2e/e2e_live.py              browser test against the real backend (Playwright)
├─ .gitignore
└─ README.md
```

The frontend stays in **TypeScript** (`.tsx`/`.ts`) for type safety. The `@/` import alias points to `frontend/src`.

## 3. Setup

### Prerequisites
- Python **3.11–3.13**, Node **20+**
- API keys: [Google AI Studio](https://aistudio.google.com/apikey) (Gemini) and [ElevenLabs](https://elevenlabs.io/app/settings/api-keys) (STT + TTS)

### Backend (terminal 1, Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate               # if blocked: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install -r requirements.txt       # use requirements-dev.txt to also run the tests
copy .env.example .env                # then paste GEMINI_API_KEY and ELEVENLABS_API_KEY into .env
python -m uvicorn app.main:app --reload --port 8000
```

### Frontend (terminal 2)

```powershell
cd frontend
npm install
npm run dev                           # http://localhost:5173 (uses .env.development → backend on :8000)
```

On macOS/Linux use `source .venv/bin/activate` and `cp .env.example .env`; everything else is the same.

The first start creates `backend/app/data/medivoice.db` and seeds:
- specialities and 5 doctors
- 14 days of slots, extended on every start
- a few sample bookings (turn these off with `SEED_SAMPLE_APPOINTMENTS=false`)

Data persists across restarts. Delete the `.db` file to reset it.

Open http://localhost:8000/docs for interactive API docs. `GET /api/health` reports whether the voice pipeline can start.

## 4. Configuration

**Backend `backend/.env`.** This is the only place secrets live. It is git-ignored.

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | — (required for voice) | Gemini LLM |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.1-flash-lite` | Transient-error fallback; function calling is supported |
| `ELEVENLABS_API_KEY` | — (required for voice) | STT + TTS |
| `ELEVENLABS_STT_MODEL` | `scribe_v2_realtime` | Realtime STT model |
| `ELEVENLABS_TTS_MODEL` | `eleven_flash_v2_5` | TTS model |
| `ELEVENLABS_VOICE_ID` | `21m00Tcm4TlvDq8ikWAM` | TTS voice; API entitlement depends on your ElevenLabs plan |
| `DATABASE_URL` | `sqlite:///./app/data/medivoice.db` | Relative paths resolve from `backend/` |
| `CLINIC_TIMEZONE` | `Asia/Kolkata` | "today", slot times |
| `CORS_ORIGINS` | localhost 5173/4173 | Allowed dashboard origins |
| `ENABLE_VAD` | `true` | Silero VAD |

Missing keys never crash the server:
- REST keeps working.
- `/api/health` lists exactly what is missing.
- `/ws` closes with code 1011 and the reason.
- The call UI shows that reason instead of pretending to connect.

**Frontend (`frontend/.env.development`, `frontend/.env.example`).** `VITE_*` values are public: they are inlined into the bundle, so never put keys there.
- `.env.development`: `VITE_API_BASE_URL=http://localhost:8000/api` and `VITE_VOICE_WS_URL=ws://localhost:8000/ws`.
- Leave both empty, or switch on Settings → *Force demo mode*, to run the offline demo with a scripted receptionist. The UI always labels it **Demo**.
- For a production build pointed at the backend, set the same two variables when running `npm run build`.

## 5. REST API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | DB status, `voice_ready`, `voice_errors` |
| GET | `/api/doctors` | Doctors with speciality, working days, slots for the next 14 days |
| GET | `/api/doctors/{id}` | 404 if unknown |
| GET | `/api/doctors/{id}/availability?date=YYYY-MM-DD` | Future open slots |
| GET | `/api/appointments[?phone=]` | All appointments, or active ones for a phone |
| POST | `/api/appointments` | `{phoneNumber, doctorId, slotId, reason?, source?}` → 201 |
| DELETE | `/api/appointments/{id}[?phone=]` | Cancels and frees the slot; `phone` must match if given |
| GET | `/api/calls`, `/api/calls/{id}` | Voice sessions with transcripts |
| GET | `/api/specialities` | |

Errors are returned as `{"detail": "...", "code": "..."}`. The possible codes are:
- `invalid_phone` (422)
- `slot_taken` and `caller_time_clash` (409)
- `slot_in_past` and `slot_doctor_mismatch` (422)
- `phone_mismatch` (403)
- `already_cancelled` (409)
- `not_found` (404)
- `invalid_request` (422)

**Double-booking protection** works at two levels:
1. The slot is claimed with an atomic `UPDATE … WHERE status='available'`.
2. A partial unique index allows only one active appointment per slot, so concurrent writers cannot both succeed.

## 6. Voice agent

### Function-calling tools (`backend/app/agent/tools.py`)

| Tool | What it does |
|---|---|
| `check_doctor_availability(doctor, date?)` | Matches a doctor name, speciality or keyword. Returns open slots on that date, or the next dates that have openings. |
| `book_appointment(doctor_id, slot_id, phone_number, reason?)` | Requires the confirmed phone. Re-checks the slot, blocks double booking and saves to SQLite. If the slot was taken, it returns alternatives. |
| `cancel_appointment(phone_number, appointment_id?, doctor?, date?)` | Without an id it looks up and lists matches, and asks which one when there are several. With an id it cancels, but only an appointment already presented in this call and confirmed afterwards. |
| `register_phone_number(phone_number)` / `confirm_phone_number(confirmed)` | Helpers that enforce the phone rule (below). |

Each successful action also sends an RTVI server message (`appointment_booked`, `appointment_cancelled` or `availability_checked`). The call UI uses it to show a confirmation card, refresh the dashboard and highlight the affected row.

### Phone-number rule: enforced in code, not only in the prompt
1. The caller speaks a number. `register_phone_number` validates it: 10 digits starting 6–9, with spoken forms like "double eight" and "oh" accepted. It returns a digit-by-digit readback, e.g. `9 8 4 8 0 - 2 1 3 4 5`.
2. Aria reads the number back and asks for confirmation.
3. `confirm_phone_number` is **rejected unless the caller has spoken again** since registration. The check counts caller turns in the LLM context, so the model cannot confirm the number on its own.
4. `book_appointment` and `cancel_appointment` reject any number that is not exactly the confirmed one.

There is no login, OTP or caller ID. The spoken number is the only identity.

### Conversation behaviour
- Gemini keeps the full conversation context, so it can ask follow-up questions (which doctor, which day, which appointment).
- Tool errors come back as `{"ok": false, "error", "code"}` so the model can explain them, e.g. an invalid number, a day off or a taken slot.
- The greeting itself is generated by Gemini; no AI reply is hardcoded.

## 7. Database

| Table | Content |
|---|---|
| `specialities` | name and matching keywords (e.g. "heart" → Cardiologist) |
| `doctors` | speciality, experience, working days, daily slot times, room, bio |
| `appointment_slots` | one row per doctor/date/time, `available` or `booked`, UTC `starts_at` |
| `appointments` | phone (`+91XXXXXXXXXX`), doctor, slot, status, source (`voice`/`dashboard`), reason, call link, created/cancelled timestamps |
| `call_sessions` | start/connect/end time, status (`completed`/`missed`/`failed`), confirmed phone, outcome, error |
| `transcript_messages` | ordered caller/assistant turns per call (spoken and typed) |

The dashboard reads everything from these tables. localStorage holds only UI preferences, plus the optional offline demo data.

## 8. Testing

```powershell
# Backend (from backend/, venv active, requirements-dev.txt installed)
python -m pytest -q
# Frontend unit tests (from frontend/)
npm test
# Browser end-to-end against the real backend (backend on :8000)
cd frontend
$env:VITE_API_BASE_URL="http://localhost:8000/api"; $env:VITE_VOICE_WS_URL="ws://localhost:8000/ws"; npm run build; npx vite preview --port 4173
# new terminal, from MediVoice-AI/
pip install playwright; python -m playwright install chromium
python e2e/e2e_live.py
```

| Suite | Count | Covers |
|---|---|---|
| `tests/test_api.py` | 15 | health and missing keys, listing, 404s, availability, booking, invalid booking, double booking, past slot, caller time clash, cancel, cancel with wrong phone, multiple appointments, persistence across restart, `/ws` rejection without keys |
| `tests/test_phone.py` | 16 | number normalisation, spoken digits, invalid numbers, readback |
| `tests/test_tools.py` | 19 | availability (speciality, name, day off, unknown), phone confirmation enforcement, booking via tool, double booking via tool, cancel flows (none, single, multiple, unlisted, other caller's) |
| `tests/test_pipeline.py` | 12 | pipeline built with the real ElevenLabs/Gemini service classes, processor order, Gemini tool declarations, tool execution through Pipecat `FunctionCallParams` and `LLMContext`, **integration scenarios 1–3** (booking, cancellation, availability), transcript persistence, call status |
| `frontend/src/__tests__` (Vitest) | 9 | REST contract (paths, methods, error codes), activity feed, RTVI event parsing, call phases |
| `e2e/e2e_live.py` | 9 checks | UI booking → SQLite, invalid phone, row highlight, double booking, persistence after restart, UI cancel frees the slot, call UI shows backend config error |

Not covered by automated tests, because no keys were available: real audio through ElevenLabs STT/TTS and real Gemini output.

## 9. Verifying the live integrations

```powershell
cd backend; .venv\Scripts\activate
python scripts/verify_live.py
```

The script uses the same service classes as the pipeline:
1. **Gemini** must call `check_doctor_availability` for a caller question; the call runs against your SQLite DB.
2. **ElevenLabs TTS** synthesises a sentence.
3. **ElevenLabs Realtime STT** must transcribe that audio back.

Exit code 0 means all three passed. Then make a real call: `npm run dev` (in `frontend/`) → AI Assistant → Start Call, and follow [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## 10. Security
- API keys are read only from `backend/.env` (git-ignored). `.env.example` files contain placeholders only.
- The frontend never receives keys; it only knows the backend URLs.
- CORS is restricted to the configured dashboard origins.
- Unhandled errors are logged server-side and returned as a generic 500. Tool failures are logged and reported to the model; nothing is silently swallowed.

## 11. Troubleshooting
| Symptom | Fix |
|---|---|
| Call UI: "Voice backend not ready: GEMINI_API_KEY is not set" | Add keys to `backend/.env`, restart the backend |
| "Cannot reach the MediVoice backend" | Start uvicorn on :8000; check `VITE_API_BASE_URL` |
| `ZoneInfoNotFoundError` on Windows | `pip install tzdata` (already in requirements) |
| Mic blocked | Allow the microphone for localhost; you can still type during a call |
| Stale data | Delete `backend/app/data/medivoice.db*` and restart |

## 12. Known limitations
- Live STT/TTS/Gemini quality and latency are not verified in this repo (no keys during development).
- Phone numbers are Indian mobile format only (+91, starting 6–9).
- There is one clinic and one timezone; slot times are fixed per doctor.
- The dashboard has no authentication. It is an internal admin tool and should be run on a trusted network.

## Frontend features (unchanged from the original UI)
- **Overview**: stats, assistant card with the orb, today's appointments, activity feed (in live mode built from DB rows).
- **AI Assistant**: OGL orb, 7 call states, mute and end controls, live transcript with a typed fallback, phone-style overlay with steps (a failed call never shows *Connected*), booking confirmation cards.
- **Doctors, Appointments, Call History, Settings**: search, filters, dialogs, pagination, transcript viewer, light/dark/system themes, reduced motion, notifications, responsive layout, loading, empty and error states.
