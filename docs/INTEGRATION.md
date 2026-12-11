# Frontend ↔ backend integration

The backend in `backend/` implements this contract. The full endpoint list is in the main README (section 5).

## Configuration (public values only)
```
VITE_API_BASE_URL=http://localhost:8000/api   # REST
VITE_VOICE_WS_URL=ws://localhost:8000/ws      # Pipecat WebSocket transport
```
Leave both empty, or enable *Force demo mode* in Settings, to run offline. The UI always labels which mode is active.

## REST (frontend/src/services/api.ts → createHttpApi)
| Client method | Request |
|---|---|
| `getHealth` | `GET /health` (checked before every live call) |
| `getDoctors` | `GET /doctors` |
| `getAvailableSlots(id, date?)` | `GET /doctors/{id}/availability?date=` |
| `getAppointments` | `GET /appointments` |
| `bookAppointment` | `POST /appointments` `{phoneNumber, doctorId, slotId, reason?, source?}` |
| `cancelAppointment(id)` | `DELETE /appointments/{id}` |
| `getCalls` | `GET /calls` |

Responses use camelCase field names that match `frontend/src/types/index.ts`. Errors are `{detail, code}` and surface as `ApiError(message=detail, status, code)`. In live mode the activity feed is derived from `createdAt` / `cancelledAt` on appointments and from completed calls.

## Voice (frontend/src/services/voice.ts → PipecatVoiceSession)
- `PipecatClient` + `WebSocketTransport` (protobuf serializer) connects with `client.connect({ wsUrl })`.
- Transcripts come from the RTVI `user-transcription` and `bot-output` messages.
- *Connected* is shown only on transport state `ready`, i.e. after the backend pipeline sends bot-ready.
- Typed messages use RTVI `send-text`. The backend appends them to the LLM context and stores them in the transcript.
- Clinic events arrive as RTVI server messages:
  ```json
  {"type": "appointment_booked" | "appointment_cancelled",
   "data": {"appointment_id", "doctor_name", "speciality", "date", "time": "HH:MM", "status"}}
  {"type": "availability_checked", "data": {"doctor_name", "speciality", "date"}}
  ```
  On each event the UI shows a confirmation card and a toast, re-fetches data and highlights the row.
- If the backend lacks keys, `/ws` closes with 1011 and a reason, and the health pre-check shows the same message in the call UI.
