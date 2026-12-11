"""FastAPI application: REST API (/api) + real-time voice WebSocket (/ws)."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.routes.routes import router
from app.config import get_settings
from app.database import SessionLocal, init_db
from app.errors import install_error_handlers
from app.seed import run_seed

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("medivoice")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    init_db()
    with SessionLocal() as db:
        run_seed(db)
    errors = settings.voice_config_errors()
    if errors:
        log.warning("Voice pipeline NOT ready: %s", " | ".join(errors))
    else:
        log.info("Voice pipeline configured (Gemini %s, ElevenLabs STT %s / TTS %s)", settings.gemini_model, settings.elevenlabs_stt_model, settings.elevenlabs_tts_model)
    yield


app = FastAPI(title="MediVoice AI API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
install_error_handlers(app)
app.include_router(router)


@app.get("/", include_in_schema=False)
def root():
    return {"name": "MediVoice AI API", "docs": "/docs", "health": "/api/health", "voice": "/ws"}


@app.websocket("/ws")
async def voice_ws(websocket: WebSocket):
    settings = get_settings()
    await websocket.accept()
    errors = settings.voice_config_errors()
    if errors:
        # 1011 = server cannot fulfil; the reason is shown in the call UI.
        reason = ("Voice unavailable: " + "; ".join(errors))[:120]
        log.warning("Rejecting voice connection: %s", reason)
        await websocket.close(code=1011, reason=reason)
        return
    from app.voice.pipeline import run_call  # heavy imports only when a call starts

    try:
        await run_call(websocket, settings)
    except WebSocketDisconnect:
        log.info("Voice websocket disconnected")
