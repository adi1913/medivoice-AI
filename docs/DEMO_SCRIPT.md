# 3-minute demo script

**Setup.** Run the backend (`cd backend` then `python -m uvicorn app.main:app --port 8000`, keys in `backend/.env`) and the frontend (`cd frontend` then `npm run dev`). Open http://localhost:5173 and have the Appointments page ready in a second tab.

| Time | Do | Say / show |
|---|---|---|
| 0:00–0:20 | Overview page | "Clinic dashboard. Every number here is read from SQLite through the FastAPI backend. The **Live** badge means real backend mode." |
| 0:20–0:35 | `http://localhost:8000/api/health` | `voice_ready: true`. Keys live only on the backend. |
| 0:35–1:30 | AI Assistant → **Start Call** (steps: Initializing → Connecting → Connected) | **Scenario 1, booking.** You: "Hi, I need a cardiologist tomorrow." (cardiology works Mon, Tue, Thu and Fri; on other days say "on Monday".) Aria offers times. You: "Ten thirty please." Aria asks for your number. You: "Nine eight four eight zero, two one three four five." Aria reads it back digit by digit and asks if it is correct. You: "Yes." Aria confirms the booking. A confirmation card appears in the call UI and a toast pops up. |
| 1:30–1:45 | Switch to the Appointments tab | The new row is highlighted, with source *voice*. |
| 1:45–2:15 | Same call | **Scenario 3, availability.** "Is Dr. Ananya available on Saturday?" Aria says it's her day off and offers the next dates. |
| 2:15–2:50 | Same call | **Scenario 2, cancellation.** "I want to cancel my appointment." Number, readback, "yes". Aria describes the appointment. "Yes, cancel it." Confirmation appears; the row turns *cancelled* and the slot is free again. |
| 2:50–3:00 | End call → Call History | Transcript stored with status *completed*. "Restart the backend and everything is still here." |

**Optional edge cases.**
- Say a 9-digit number: Aria asks for it again.
- Say "no" at the readback: Aria asks for the number again.
- Book the same slot from the dashboard: "Sorry, that slot has just been booked."
