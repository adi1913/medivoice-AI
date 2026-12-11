# How the voice pipeline works

One browser call means one WebSocket (`/ws`) and one Pipecat `PipelineWorker`. The backend creates a `call_sessions` row first and closes it when the call ends.

1. **Transport.** The `@pipecat-ai/client-js` WebSocket transport streams 16 kHz mic PCM as protobuf frames. FastAPI hands the socket to `FastAPIWebsocketTransport`. RTVI is enabled, so the same socket also carries transcripts and our custom events to the UI. The UI moves to *Connected* only when the backend signals bot-ready.
2. **STT.** `ElevenLabsRealtimeSTTService` (Scribe realtime) receives the audio. Silero VAD runs in the user aggregator, and on end of speech the STT segment is committed (manual commit strategy). A short speech timeout decides when the caller's turn is over.
3. **LLM.** The final transcript is appended to an `LLMContext` that holds the whole conversation and the 5 tool schemas. Gemini retries transient request/stream failures asynchronously with exponential backoff and jitter, then uses `GEMINI_FALLBACK_MODEL` if needed. The fallback uses the same context and tool schemas.
4. **Tools.** Function calls run `ClinicTools`, which calls the same `services/clinic.py` code as the REST API, on SQLite. Results go back into the context, and Gemini then phrases the answer. Booking and cancellation also push an RTVI server message so the dashboard refreshes and highlights the row.
5. **TTS.** Gemini's text streams into `ElevenLabsTTSService`. ElevenLabs returns mono PCM at 24 kHz; Pipecat frames it through `transport.output()` and the browser's Pipecat WebSocket transport plays it. Barge-in (interruption) is handled by Pipecat. Some ElevenLabs accounts cannot synthesize premade voices through the API; an HTTP 402 `paid_plan_required` response must be resolved by using an API-eligible voice or upgrading the account. The WebSocket may otherwise close a context without audio, which is not a successful synthesis.
6. **Persistence.** On every assistant turn the transcript recorder writes any new caller messages (spoken or typed) and the assistant message to `transcript_messages`. When the call ends, its status is set to `completed`, `missed` or `failed`.

**Phone confirmation is a code-level gate.** `confirm_phone_number` succeeds only if the caller has spoken since the number was registered (caller turns are counted in the context). `book_appointment` and `cancel_appointment` accept only that confirmed number.

**What is verified.**
- With mocks and dummy keys: pipeline construction with the real service classes, the tool schema sent to Gemini, and tool execution through Pipecat's `FunctionCallParams`.
- Gemini fallback `gemini-3.1-flash-lite` was verified against the configured key with an actual function-call request.
- Real network TTS output and browser playback require an ElevenLabs voice the configured account can use through its API; run `backend/scripts/verify_live.py` after configuring that entitlement.
