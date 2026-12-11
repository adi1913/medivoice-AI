"""Real-time voice pipeline (Pipecat).

  browser mic ──WebSocket(protobuf)──▶ FastAPIWebsocketTransport.input()
      ▶ ElevenLabs Realtime STT (scribe, committed on Silero VAD stop)
      ▶ user context aggregator (turn detection)
      ▶ Google Gemini (function calling → ClinicTools → SQLite)
      ▶ ElevenLabs TTS
      ▶ transport.output() ──WebSocket──▶ browser speaker
      ▶ assistant context aggregator

RTVI (enabled by default on PipelineWorker) streams user/bot transcripts and our
custom clinic events (booking/cancellation) to the @pipecat-ai/client-js frontend.
"""

from __future__ import annotations

import asyncio
import logging
import random
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from app.agent.prompts import GREETING_INSTRUCTION, build_system_prompt
from app.agent.session import CallState
from app.agent.tools import ClinicTools, register_tools, tool_schemas
from app.config import Settings, get_settings
from app.database import SessionLocal
from app.models import utcnow
from app.services import clinic

from pipecat.services.google.llm import GoogleLLMService

log = logging.getLogger("medivoice.voice")


def _is_retryable_gemini_error(error: Exception) -> bool:
    if isinstance(error, (TimeoutError, ConnectionError, OSError)):
        return True

    status = getattr(error, "code", None) or getattr(error, "status_code", None)
    if callable(status):
        status = status()
    if status in {429, 500, 502, 503, 504}:
        return True

    return str(getattr(error, "status", "")).upper() in {
        "DEADLINE_EXCEEDED",
        "RESOURCE_EXHAUSTED",
        "UNAVAILABLE",
    }


class RetryingGoogleLLMService(GoogleLLMService):
    """Gemini service that retries transient stream failures, then uses a fallback model."""

    def __init__(self, *, fallback_model: str, **service_kwargs):
        self._fallback_model = fallback_model
        self._last_successful_model: str | None = None
        self._retry_lock = asyncio.Lock()
        super().__init__(**service_kwargs)

    async def _stream_attempt(self, context, model):
        original_model = self._settings.model
        self._settings.model = model
        try:
            async for chunk in super()._stream_response(context):
                yield chunk
        finally:
            self._settings.model = original_model

    async def _stream_response(self, context):
        async with self._retry_lock:
            primary_model = self._settings.model
            model_attempts = [primary_model] * 2
            if self._fallback_model and self._fallback_model != primary_model:
                model_attempts.append(self._fallback_model)

            for attempt, model in enumerate(model_attempts):
                emitted_chunk = False
                try:
                    async for chunk in self._stream_attempt(context, model):
                        emitted_chunk = True
                        self._last_successful_model = model
                        yield chunk
                    self._last_successful_model = model
                    return
                except Exception as error:
                    if emitted_chunk or not _is_retryable_gemini_error(error) or attempt == len(model_attempts) - 1:
                        raise

                    delay = min(0.75, 0.25 * (2**attempt)) * random.uniform(0.75, 1.25)
                    next_model = model_attempts[attempt + 1]
                    log.warning(
                        "%s transient Gemini failure (%s); retrying with %s in %.2fs",
                        self,
                        getattr(error, "code", type(error).__name__),
                        next_model,
                        delay,
                    )
                    await asyncio.sleep(delay)


@dataclass
class VoiceServices:
    stt: Any
    llm: Any
    tts: Any


def create_services(settings: Settings, system_prompt: str) -> VoiceServices:
    """Instantiate the real ElevenLabs + Gemini services (keys come from backend env only)."""
    from pipecat.services.elevenlabs.stt import CommitStrategy, ElevenLabsRealtimeSTTService
    from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
    stt = ElevenLabsRealtimeSTTService(
        api_key=settings.elevenlabs_api_key,
        commit_strategy=CommitStrategy.MANUAL,  # commit when Silero VAD detects end of speech
        settings=ElevenLabsRealtimeSTTService.Settings(model=settings.elevenlabs_stt_model),
    )
    tts = ElevenLabsTTSService(
        api_key=settings.elevenlabs_api_key,
        settings=ElevenLabsTTSService.Settings(model=settings.elevenlabs_tts_model, voice=settings.elevenlabs_voice_id),
    )
    llm = RetryingGoogleLLMService(
        api_key=settings.gemini_api_key,
        settings=GoogleLLMService.Settings(model=settings.gemini_model, system_instruction=system_prompt),
        fallback_model=settings.gemini_fallback_model,
        stream_idle_timeout_secs=10,
    )
    return VoiceServices(stt=stt, llm=llm, tts=tts)


def _text_of(message: dict[str, Any]) -> str:
    content = message.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(p.get("text", "") for p in content if isinstance(p, dict) and p.get("type") == "text")
    return ""


class TranscriptRecorder:
    """Persists caller and assistant turns to SQLite in conversation order.

    Caller messages are read from the LLM context, so both spoken turns and
    text typed in the call UI (RTVI send-text) are captured.
    """

    def __init__(self, call_id: str, context: Any, session_factory: Callable = SessionLocal):
        self.call_id = call_id
        self.context = context
        self._session_factory = session_factory
        self._user_seen = 0

    def flush_user(self) -> None:
        users = [m for m in self.context.get_messages() if isinstance(m, dict) and m.get("role") == "user"]
        new = users[self._user_seen :]
        self._user_seen = len(users)
        if not new:
            return
        with self._session_factory() as db:
            for m in new:
                text = _text_of(m)
                if text and not text.startswith("[system]"):
                    clinic.add_transcript(db, self.call_id, "user", text)

    def add_assistant(self, text: str) -> None:
        self.flush_user()
        if text and text.strip():
            with self._session_factory() as db:
                clinic.add_transcript(db, self.call_id, "assistant", text)


def build_worker(
    websocket: Any,
    call_id: str,
    *,
    settings: Settings | None = None,
    services: VoiceServices | None = None,
    session_factory: Callable = SessionLocal,
    transport: Any = None,
):
    """Assemble the pipeline and worker for one call. `services`/`transport` are injectable for tests."""
    from pipecat.audio.vad.silero import SileroVADAnalyzer
    from pipecat.frames.frames import EndFrame, LLMMessagesAppendFrame
    from pipecat.pipeline.pipeline import Pipeline
    from pipecat.pipeline.worker import PipelineParams, PipelineWorker
    from pipecat.processors.aggregators.llm_context import LLMContext
    from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair, LLMUserAggregatorParams
    from pipecat.turns.user_stop.speech_timeout_user_turn_stop_strategy import SpeechTimeoutUserTurnStopStrategy
    from pipecat.turns.user_turn_strategies import UserTurnStrategies

    settings = settings or get_settings()

    with session_factory() as db:
        doctors = clinic.list_doctors(db)
        prompt = build_system_prompt(clinic.list_specialities(db), [f"{d.name} ({d.speciality.name})" for d in doctors])

    if transport is None:
        from pipecat.serializers.protobuf import ProtobufFrameSerializer
        from pipecat.transports.websocket.fastapi import FastAPIWebsocketParams, FastAPIWebsocketTransport

        transport = FastAPIWebsocketTransport(
            websocket,
            params=FastAPIWebsocketParams(
                audio_in_enabled=True,
                audio_out_enabled=True,
                add_wav_header=False,
                serializer=ProtobufFrameSerializer(),
                session_timeout=settings.voice_idle_timeout_secs,
            ),
        )

    services = services or create_services(settings, prompt)
    state = CallState(call_id=call_id)
    context = LLMContext(messages=[], tools=tool_schemas())
    vad = SileroVADAnalyzer() if settings.enable_vad else None
    aggregators = LLMContextAggregatorPair(
        context,
        user_params=LLMUserAggregatorParams(
            vad_analyzer=vad,
            user_turn_strategies=UserTurnStrategies(stop=[SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=0.8)]),
        ),
    )

    pipeline = Pipeline(
        [
            transport.input(),
            services.stt,
            aggregators.user(),
            services.llm,
            services.tts,
            transport.output(),
            aggregators.assistant(),
        ]
    )
    worker = PipelineWorker(
        pipeline,
        params=PipelineParams(
            audio_in_sample_rate=16000,
            audio_out_sample_rate=24000,
            enable_metrics=True,
            enable_usage_metrics=True,
        ),
        idle_timeout_secs=settings.voice_idle_timeout_secs,
    )

    shutdown_requested = False

    async def request_shutdown(reason: str) -> None:
        nonlocal shutdown_requested
        if shutdown_requested:
            return
        shutdown_requested = True
        log.info("call %s: ending pipeline (%s)", call_id, reason)
        await worker.queue_frames([EndFrame()])

    async def emit(event: dict[str, Any]) -> None:
        await worker.rtvi.send_server_message(event)

    tools = ClinicTools(session_factory, state, emit=emit)
    register_tools(services.llm, tools)
    recorder = TranscriptRecorder(call_id, context, session_factory)
    greeting_queued = False

    @aggregators.assistant().event_handler("on_assistant_turn_stopped")
    async def _on_assistant_turn(_aggregator, message):
        recorder.add_assistant(getattr(message, "content", "") or "")

    @aggregators.user().event_handler("on_user_turn_stopped")
    async def _on_user_turn(_aggregator, _strategy, _message):
        recorder.flush_user()

    @worker.rtvi.event_handler("on_client_ready")
    async def _on_client_ready(_rtvi):
        nonlocal greeting_queued
        if greeting_queued:
            log.warning("call %s: ignored duplicate client-ready greeting request", call_id)
            return
        greeting_queued = True
        with session_factory() as db:
            clinic.update_call(db, call_id, connected_at=utcnow())
        await emit({"type": "session_ready", "data": {"call_id": call_id}})
        log.info("call %s: voice pipeline ready", call_id)
        # The greeting is generated by Gemini, not hardcoded.
        await worker.queue_frames([LLMMessagesAppendFrame(messages=[{"role": "user", "content": f"[system] {GREETING_INSTRUCTION}"}], run_llm=True)])

    @transport.event_handler("on_client_disconnected")
    async def _on_disconnected(_transport, _client):
        log.info("call %s: client disconnected", call_id)
        await request_shutdown("client disconnected")

    @transport.event_handler("on_session_timeout")
    async def _on_session_timeout(_transport, _client):
        log.warning("call %s: websocket session timed out", call_id)
        await request_shutdown("websocket session timeout")

    return worker, state, context


async def run_call(websocket: Any, settings: Settings | None = None) -> None:
    """Entry point used by the /ws endpoint. Owns the CallSession row lifecycle."""
    from pipecat.workers.runner import WorkerRunner

    with SessionLocal() as db:
        call = clinic.create_call(db)
        call_id = call.id
    error: str | None = None
    state: CallState | None = None
    try:
        worker, state, _ = build_worker(websocket, call_id, settings=settings)
        runner = WorkerRunner(handle_sigint=False)
        await runner.add_workers(worker)
        await runner.run()
    except Exception as exc:
        log.exception("call %s: pipeline failed", call_id)
        error = f"{type(exc).__name__}: {exc}"[:500]
        raise
    finally:
        with SessionLocal() as db:
            clinic.finish_call(db, call_id, error=error)
        log.info("call %s finished (booked=%s cancelled=%s)", call_id, state.booked_ids if state else [], state.cancelled_ids if state else [])
