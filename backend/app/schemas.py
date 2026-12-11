"""API schemas. Field names are camelCase to match the frontend's TypeScript types."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class SlotOut(CamelModel):
    id: str
    doctor_id: str
    date: str
    time: str
    status: Literal["available", "booked"]


class DoctorOut(CamelModel):
    id: str
    name: str
    speciality: str
    experience: int
    available_days: list[str]
    slots: list[SlotOut]
    qualification: str | None = None
    room: str | None = None
    bio: str | None = None


class AppointmentOut(CamelModel):
    id: str
    phone_number: str
    doctor_id: str
    slot_id: str
    date: str
    time: str
    status: Literal["confirmed", "cancelled", "completed", "pending"]
    created_at: str | None = None
    cancelled_at: str | None = None
    source: Literal["voice", "dashboard"] | None = None
    reason: str | None = None


class AppointmentCreate(CamelModel):
    phone_number: str = Field(min_length=1, max_length=60)
    doctor_id: str
    slot_id: str
    reason: str | None = Field(default=None, max_length=200)
    source: Literal["voice", "dashboard"] = "dashboard"


class TranscriptMessageOut(CamelModel):
    id: str
    role: Literal["user", "assistant"]
    text: str
    timestamp: str


class CallOut(CamelModel):
    id: str
    phone_number: str
    started_at: str
    duration_sec: int
    status: Literal["completed", "missed", "failed", "in_progress"]
    transcript: list[TranscriptMessageOut]
    mode: Literal["live"] = "live"
    outcome: str | None = None


class HealthOut(BaseModel):
    status: Literal["ok"]
    database: Literal["ok", "error"]
    voice_ready: bool
    voice_errors: list[str]
    clinic: str
    timezone: str
    server_time: str
