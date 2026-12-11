"""Application configuration loaded from environment variables / backend/.env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    # ── Clinic ──
    clinic_name: str = "Sunrise Multispeciality Clinic"
    clinic_timezone: str = "Asia/Kolkata"

    # ── Database ──
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'app' / 'data' / 'medivoice.db').as_posix()}"
    seed_sample_appointments: bool = True
    schedule_days_ahead: int = 14

    # ── HTTP ──
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"

    # ── Google Gemini (LLM) ──
    gemini_api_key: str = Field(default="", validation_alias=AliasChoices("GEMINI_API_KEY", "GOOGLE_API_KEY"))
    gemini_model: str = "gemini-3.8-flash"
    gemini_fallback_model: str = "gemini-3.1-flash-lite"

    # ── ElevenLabs (STT + TTS) ──
    elevenlabs_api_key: str = ""
    elevenlabs_stt_model: str = "scribe_v2_realtime"
    elevenlabs_tts_model: str = "eleven_flash_v2_5"
    # Default: ElevenLabs' Rachel premade voice. API use depends on account entitlements.
    elevenlabs_voice_id: str = "21m00Tcm4TlvDq8ikWAM"

    # ── Voice pipeline ──
    enable_vad: bool = True
    voice_idle_timeout_secs: int = 300

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def voice_config_errors(self) -> list[str]:
        """Human-readable problems that prevent the voice pipeline from starting."""
        errors: list[str] = []
        if not self.gemini_api_key.strip():
            errors.append("GEMINI_API_KEY is not set (Google AI Studio key for the Gemini LLM).")
        if not self.elevenlabs_api_key.strip():
            errors.append("ELEVENLABS_API_KEY is not set (used for both speech-to-text and text-to-speech).")
        if not self.elevenlabs_voice_id.strip():
            errors.append("ELEVENLABS_VOICE_ID is empty.")
        return errors


@lru_cache
def get_settings() -> Settings:
    return Settings()
