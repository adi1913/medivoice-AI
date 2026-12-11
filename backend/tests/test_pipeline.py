"""Voice pipeline: construction with the real ElevenLabs/Gemini service classes (dummy keys,
no network), Gemini tool schema, tool execution through Pipecat's FunctionCallParams with a
real LLMContext, transcript persistence and conversation context.

Live STT/LLM/TTS network calls are NOT exercised here (see scripts/verify_live.py)."""

from datetime import timedelta
from unittest.mock import MagicMock

import pytest

from app import database
from app.agent.tools import count_user_turns
from app.clock import today_local
from app.config import Settings
from app.models import CallSession, TranscriptMessage
from app.services import clinic
from tests.conftest import PHONE

EXPECTED_TOOLS = {"check_doctor_availability", "register_phone_number", "confirm_phone_number", "book_appointment", "cancel_appointment"}


@pytest.fixture()
def built(db):
    from app.voice.pipeline import build_worker

    settings = Settings(
        gemini_api_key="test-gemini",
        gemini_model="gemini-primary-test",
        gemini_fallback_model="gemini-fallback-test",
        elevenlabs_api_key="test-eleven",
        database_url="sqlite://",
    )
    with database.SessionLocal() as s:
        call_id = clinic.create_call(s).id
    worker, state, context = build_worker(MagicMock(), call_id, settings=settings, session_factory=database.SessionLocal)
    inner = next(p for p in worker._pipeline.processors if type(p).__name__ == "Pipeline")
    return worker, state, context, inner, call_id


def test_pipeline_order_uses_real_services(built):
    _, _, _, inner, _ = built
    names = [type(p).__name__ for p in inner.processors]
    order = ["ElevenLabsRealtimeSTTService", "LLMUserAggregator", "RetryingGoogleLLMService", "ElevenLabsTTSService", "LLMAssistantAggregator"]
    idx = [next(i for i, n in enumerate(names) if n == o) for o in order]
    assert idx == sorted(idx), names
    assert "Input" in names[1] or "Input" in names[0] or any("Input" in n for n in names[:2])


def test_rtvi_enabled_for_browser_client(built):
    worker, *_ = built
    assert type(worker.rtvi).__name__ == "RTVIProcessor"
    assert worker.params.audio_in_sample_rate == 16000
    assert worker.params.audio_out_sample_rate == 24000


async def test_gemini_retries_503_then_uses_fallback(built, monkeypatch):
    from app.voice import pipeline as voice_pipeline

    _, _, context, inner, _ = built
    llm = next(p for p in inner.processors if type(p).__name__ == "RetryingGoogleLLMService")
    attempts = []

    class TemporaryUnavailable(Exception):
        code = 503

    async def stream_attempt(_context, model):
        attempts.append(model)
        if model == "gemini-primary-test":
            raise TemporaryUnavailable()
        yield "fallback response"

    async def no_wait(_delay):
        return None

    monkeypatch.setattr(llm, "_stream_attempt", stream_attempt)
    monkeypatch.setattr(voice_pipeline.asyncio, "sleep", no_wait)
    monkeypatch.setattr(voice_pipeline.random, "uniform", lambda _low, _high: 1)

    chunks = [chunk async for chunk in llm._stream_response(context)]

    assert chunks == ["fallback response"]
    assert attempts == ["gemini-primary-test", "gemini-primary-test", "gemini-fallback-test"]
    assert llm._settings.model == "gemini-primary-test"
    assert llm._last_successful_model == "gemini-fallback-test"


async def test_gemini_does_not_retry_after_streaming_started(built, monkeypatch):
    _, _, context, inner, _ = built
    llm = next(p for p in inner.processors if type(p).__name__ == "RetryingGoogleLLMService")
    attempts = []

    class TemporaryUnavailable(Exception):
        code = 503

    async def stream_attempt(_context, model):
        attempts.append(model)
        yield "partial response"
        raise TemporaryUnavailable()

    monkeypatch.setattr(llm, "_stream_attempt", stream_attempt)

    with pytest.raises(TemporaryUnavailable):
        _ = [chunk async for chunk in llm._stream_response(context)]

    assert attempts == ["gemini-primary-test"]


def test_services_configured_from_settings(built):
    _, _, _, inner, _ = built
    llm = next(p for p in inner.processors if type(p).__name__ == "RetryingGoogleLLMService")
    assert set(llm._functions) >= EXPECTED_TOOLS
    assert llm._fallback_model == "gemini-fallback-test"


def test_gemini_tool_declarations(built):
    from pipecat.adapters.llm.services.gemini_adapter import GeminiLLMAdapter

    _, _, context, _, _ = built
    decl = GeminiLLMAdapter().to_provider_tools_format(context.tools)[0]["function_declarations"]
    assert {d["name"] for d in decl} == EXPECTED_TOOLS
    book = next(d for d in decl if d["name"] == "book_appointment")
    assert set(book["parameters"]["required"]) == {"doctor_id", "slot_id", "phone_number"}


def test_system_prompt_has_today_and_phone_rule():
    from app.agent.prompts import build_system_prompt
    from app.clock import now_local

    p = build_system_prompt(["Cardiologist"], ["Dr. A (Cardiologist)"])
    assert now_local().strftime("%d %B %Y") in p
    assert "register_phone_number" in p and "confirm_phone_number" in p and "Never skip" in p


class Runner:
    """Executes tool calls exactly as Pipecat's LLM service does (registered handler + FunctionCallParams)."""

    def __init__(self, built):
        from pipecat.services.llm_service import FunctionCallParams

        self.worker, self.state, self.context, inner, self.call_id = built
        self.llm = next(p for p in inner.processors if type(p).__name__ == "RetryingGoogleLLMService")
        self.events = []
        self.P = FunctionCallParams
        # capture RTVI server messages instead of sending to a socket
        async def capture(data):
            self.events.append(data)
        self.worker.rtvi.send_server_message = capture  # type: ignore[method-assign]

    def caller_says(self, text):
        self.context.add_message({"role": "user", "content": text})

    async def call(self, name, **args):
        out = {}

        async def cb(result, properties=None):
            out["r"] = result

        params = self.P(function_name=name, tool_call_id="t1", arguments=args, llm=self.llm, pipeline_worker=self.worker, context=self.context, result_callback=cb)
        await self.llm._functions[name].handler(params)
        self.context.add_message({"role": "assistant", "content": f"(tool {name})"})
        return out["r"]


async def test_scenario_1_booking_through_pipeline_tools(built, client):
    r = Runner(built)
    r.caller_says("I need a cardiologist tomorrow")
    tomorrow = (today_local() + timedelta(days=1)).isoformat()
    av = await r.call("check_doctor_availability", doctor="cardiologist", date=tomorrow)
    assert av["ok"]
    doc = next((d for d in av["doctors"] if d["slots"]), None)
    if doc is None:
        av = await r.call("check_doctor_availability", doctor=av["doctors"][0]["doctor_name"], date=av["doctors"][0]["next_available_dates"][0])
        doc = av["doctors"][0]
    slot = doc["slots"][0]["slot_id"]
    r.caller_says("the first one please")
    r.caller_says("my number is nine eight four eight zero two one three four five")
    reg = await r.call("register_phone_number", phone_number="nine eight four eight zero two one three four five")
    assert reg["readback"] == "9 8 4 8 0 - 2 1 3 4 5"
    # model tries to skip the caller's answer -> rejected in code
    early = await r.call("confirm_phone_number", confirmed=True)
    assert early["code"] == "awaiting_caller_reply"
    blocked = await r.call("book_appointment", doctor_id=doc["doctor_id"], slot_id=slot, phone_number=PHONE)
    assert blocked["code"] == "phone_not_confirmed"
    r.caller_says("yes that's correct")
    assert (await r.call("confirm_phone_number", confirmed=True))["status"] == "confirmed"
    booked = await r.call("book_appointment", doctor_id=doc["doctor_id"], slot_id=slot, phone_number=PHONE)
    assert booked["status"] == "booked"
    assert r.events[-1]["type"] == "appointment_booked"
    # dashboard (REST) sees it immediately
    mine = client.get("/api/appointments", params={"phone": PHONE}).json()
    assert [a["id"] for a in mine] == [booked["appointment_id"]] and mine[0]["source"] == "voice"
    with database.SessionLocal() as s:
        call = s.get(CallSession, r.call_id)
        assert call.phone_number == "+919848021345" and call.outcome.startswith("Booked")


async def test_scenario_2_cancellation_through_pipeline_tools(built, client, future_slot):
    doc_id, slot = future_slot()
    apt = client.post("/api/appointments", json={"phoneNumber": PHONE, "doctorId": doc_id, "slotId": slot["id"]}).json()
    r = Runner(built)
    r.caller_says("I want to cancel my appointment, my number is 98480 21345")
    await r.call("register_phone_number", phone_number="98480 21345")
    r.caller_says("yes")
    await r.call("confirm_phone_number", confirmed=True)
    look = await r.call("cancel_appointment", phone_number=PHONE)
    assert look["status"] == "needs_confirmation" and look["appointments"][0]["appointment_id"] == apt["id"]
    r.caller_says("yes cancel it")
    done = await r.call("cancel_appointment", phone_number=PHONE, appointment_id=apt["id"])
    assert done["status"] == "cancelled" and r.events[-1]["type"] == "appointment_cancelled"
    assert client.get("/api/appointments", params={"phone": PHONE}).json() == []
    assert slot["id"] in {s["id"] for s in client.get(f"/api/doctors/{doc_id}/availability").json()}


async def test_scenario_3_availability_query(built):
    r = Runner(built)
    r.caller_says("Is Dr. Ananya available?")
    av = await r.call("check_doctor_availability", doctor="Dr. Ananya")
    assert av["ok"] and av["doctors"][0]["doctor_name"] == "Dr. Ananya Sharma" and av["doctors"][0]["slots"]
    assert r.events[-1]["type"] == "availability_checked"


async def test_bad_tool_arguments_reported_not_raised(built):
    r = Runner(built)
    res = await r.call("book_appointment", doctor_id="x")  # missing args
    assert res["ok"] is False and res["code"] == "bad_arguments"


def test_count_user_turns_reads_context(built):
    _, _, context, _, _ = built
    assert count_user_turns(context) == 0
    context.add_message({"role": "user", "content": "hi"})
    context.add_message({"role": "assistant", "content": "hello"})
    context.add_message({"role": "user", "content": [{"type": "text", "text": "typed"}]})
    assert count_user_turns(context) == 2


def test_transcript_recorder_persists_in_order(built):
    from app.voice.pipeline import TranscriptRecorder

    _, _, context, _, call_id = built
    rec = TranscriptRecorder(call_id, context, database.SessionLocal)
    context.add_message({"role": "user", "content": "[system] greet"})
    rec.add_assistant("Hello, this is Aria.")
    context.add_message({"role": "user", "content": "Book a dermatologist"})
    rec.flush_user()
    context.add_message({"role": "user", "content": [{"type": "text", "text": "typed message"}]})
    rec.add_assistant("Sure.")
    with database.SessionLocal() as s:
        msgs = s.query(TranscriptMessage).filter_by(call_id=call_id).order_by(TranscriptMessage.id).all()
    assert [(m.role, m.text) for m in msgs] == [
        ("assistant", "Hello, this is Aria."),
        ("user", "Book a dermatologist"),
        ("user", "typed message"),
        ("assistant", "Sure."),
    ]


def test_call_finish_statuses(db):
    from app.models import utcnow

    c1 = clinic.create_call(db)
    clinic.finish_call(db, c1.id)
    assert db.get(CallSession, c1.id).status == "failed"  # never connected
    c2 = clinic.create_call(db)
    clinic.update_call(db, c2.id, connected_at=utcnow())
    clinic.finish_call(db, c2.id)
    assert db.get(CallSession, c2.id).status == "missed"
    c3 = clinic.create_call(db)
    clinic.update_call(db, c3.id, connected_at=utcnow())
    clinic.add_transcript(db, c3.id, "user", "hi")
    clinic.finish_call(db, c3.id)
    assert db.get(CallSession, c3.id).status == "completed"
