"""Live verification of the external services used by the voice pipeline.

Requires real keys in backend/.env. Runs the SAME Pipecat service classes the pipeline uses:
  1. Gemini (GoogleLLMService) — a caller utterance must produce a real check_doctor_availability
     function call, executed against the local SQLite DB, followed by a spoken-style reply.
  2. ElevenLabs TTS (ElevenLabsTTSService) — synthesises a sentence to PCM audio.
  3. ElevenLabs realtime STT (ElevenLabsRealtimeSTTService) — transcribes that audio back.

Usage (from backend/, venv active):
    python scripts/verify_live.py
Exit code 0 = all checks passed.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings  # noqa: E402
from app.database import SessionLocal, init_db  # noqa: E402
from app.seed import run_seed  # noqa: E402

SENTENCE = "I would like to book an appointment with a cardiologist tomorrow morning."


def _ok(name: str, detail: str) -> None:
    print(f"  PASS  {name}: {detail}")


def _fail(name: str, detail: str) -> None:
    print(f"  FAIL  {name}: {detail}")


async def check_gemini(settings) -> bool:
    from pipecat.frames.frames import LLMContextFrame, LLMTextFrame
    from pipecat.processors.aggregators.llm_context import LLMContext
    from pipecat.tests.utils import SleepFrame, run_test

    from app.agent.prompts import build_system_prompt
    from app.agent.session import CallState
    from app.agent.tools import ClinicTools, register_tools, tool_schemas
    from app.voice.pipeline import RetryingGoogleLLMService
    from app.services import clinic

    with SessionLocal() as db:
        prompt = build_system_prompt(clinic.list_specialities(db), [d.name for d in clinic.list_doctors(db)])
    llm = RetryingGoogleLLMService(
        api_key=settings.gemini_api_key,
        settings=RetryingGoogleLLMService.Settings(model=settings.gemini_model, system_instruction=prompt),
        fallback_model=settings.gemini_fallback_model,
        stream_idle_timeout_secs=10,
    )
    tools = ClinicTools(SessionLocal, CallState())
    calls: list[str] = []
    original = tools.check_doctor_availability

    async def tracked(**kw):
        calls.append(f"check_doctor_availability({kw})")
        return await original(**kw)

    tools.check_doctor_availability = tracked  # type: ignore[method-assign]
    register_tools(llm, tools)
    context = LLMContext(messages=[{"role": "user", "content": "Is there a cardiologist available tomorrow?"}], tools=tool_schemas())
    try:
        down, _ = await run_test(llm, frames_to_send=[LLMContextFrame(context), SleepFrame(sleep=12)])
    except Exception as exc:  # report, don't hide
        _fail("Gemini", f"{type(exc).__name__}: {exc}")
        return False
    text = "".join(f.text for f in down if isinstance(f, LLMTextFrame))
    if not calls:
        _fail("Gemini function calling", f"model did not call check_doctor_availability. Reply: {text[:200]!r}")
        return False
    _ok("Gemini function calling", f"{calls[0]} via {llm._last_successful_model}")
    return True


async def synth(settings) -> bytes | None:
    from pipecat.frames.frames import TTSAudioRawFrame, TTSSpeakFrame
    from pipecat.pipeline.worker import PipelineParams
    from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
    from pipecat.tests.utils import SleepFrame, run_test

    tts = ElevenLabsTTSService(
        api_key=settings.elevenlabs_api_key,
        settings=ElevenLabsTTSService.Settings(model=settings.elevenlabs_tts_model, voice=settings.elevenlabs_voice_id),
    )
    try:
        down, _ = await run_test(
            tts,
            frames_to_send=[TTSSpeakFrame(SENTENCE), SleepFrame(sleep=8)],
            pipeline_params=PipelineParams(audio_out_sample_rate=16000, audio_in_sample_rate=16000),
        )
    except Exception as exc:
        _fail("ElevenLabs TTS", f"{type(exc).__name__}: {exc}")
        return None
    audio = b"".join(f.audio for f in down if isinstance(f, TTSAudioRawFrame))
    if not audio:
        _fail("ElevenLabs TTS", "no audio returned")
        return None
    _ok("ElevenLabs TTS", f"{len(audio) / 32000:.1f}s of 16 kHz audio")
    return audio


async def check_stt(settings, audio: bytes) -> bool:
    from pipecat.frames.frames import InputAudioRawFrame, TranscriptionFrame, VADUserStartedSpeakingFrame, VADUserStoppedSpeakingFrame
    from pipecat.pipeline.worker import PipelineParams
    from pipecat.services.elevenlabs.stt import CommitStrategy, ElevenLabsRealtimeSTTService
    from pipecat.tests.utils import SleepFrame, run_test

    stt = ElevenLabsRealtimeSTTService(
        api_key=settings.elevenlabs_api_key,
        commit_strategy=CommitStrategy.MANUAL,
        settings=ElevenLabsRealtimeSTTService.Settings(model=settings.elevenlabs_stt_model),
    )
    chunk = 3200  # 100 ms @ 16 kHz 16-bit mono
    frames = [SleepFrame(sleep=2), VADUserStartedSpeakingFrame()]
    for i in range(0, len(audio), chunk):
        frames += [InputAudioRawFrame(audio=audio[i : i + chunk], sample_rate=16000, num_channels=1), SleepFrame(sleep=0.1)]
    frames += [SleepFrame(sleep=0.5), VADUserStoppedSpeakingFrame(), SleepFrame(sleep=6)]
    try:
        down, _ = await run_test(stt, frames_to_send=frames, pipeline_params=PipelineParams(audio_in_sample_rate=16000), start_timeout=10)
    except Exception as exc:
        _fail("ElevenLabs STT", f"{type(exc).__name__}: {exc}")
        return False
    text = " ".join(f.text for f in down if isinstance(f, TranscriptionFrame)).strip()
    if "cardiolog" not in text.lower():
        _fail("ElevenLabs STT", f"unexpected transcript {text!r}")
        return False
    _ok("ElevenLabs STT", repr(text))
    return True


async def main() -> int:
    settings = get_settings()
    errors = settings.voice_config_errors()
    if errors:
        print("Cannot run live checks:\n  - " + "\n  - ".join(errors))
        print("Create backend/.env from .env.example and add your keys.")
        return 2
    init_db()
    with SessionLocal() as db:
        run_seed(db)
    print("Running live checks ...")
    results = [await check_gemini(settings)]
    audio = await synth(settings)
    results.append(audio is not None)
    results.append(await check_stt(settings, audio) if audio else False)
    passed = sum(results)
    print(f"\n{passed}/{len(results)} live checks passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
