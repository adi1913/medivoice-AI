"""ORM → API schema conversion."""

from __future__ import annotations

from app.clock import as_utc
from app.models import Appointment, AppointmentSlot, CallSession, Doctor
from app.phone import display_phone
from app.schemas import AppointmentOut, CallOut, DoctorOut, SlotOut, TranscriptMessageOut
from app.services.clinic import call_duration, schedule_window


def slot_out(s: AppointmentSlot) -> SlotOut:
    return SlotOut(id=s.id, doctor_id=s.doctor_id, date=s.date, time=s.time, status=s.status)  # type: ignore[arg-type]


def doctor_out(d: Doctor) -> DoctorOut:
    start, end = schedule_window()
    return DoctorOut(
        id=d.id,
        name=d.name,
        speciality=d.speciality.name,
        experience=d.experience_years,
        available_days=d.available_days_list,
        slots=[slot_out(s) for s in d.slots if start <= s.date <= end],
        qualification=d.qualification,
        room=d.room,
        bio=d.bio,
    )


def appointment_out(a: Appointment) -> AppointmentOut:
    return AppointmentOut(
        id=a.id,
        phone_number=display_phone(a.phone_number),
        doctor_id=a.doctor_id,
        slot_id=a.slot_id,
        date=a.date,
        time=a.time,
        status=a.status,  # type: ignore[arg-type]
        created_at=as_utc(a.created_at).isoformat() if a.created_at else None,
        cancelled_at=as_utc(a.cancelled_at).isoformat() if a.cancelled_at else None,
        source=a.source,  # type: ignore[arg-type]
        reason=a.reason,
    )


def call_out(c: CallSession) -> CallOut:
    return CallOut(
        id=c.id,
        phone_number=display_phone(c.phone_number) if c.phone_number else "Unverified caller",
        started_at=as_utc(c.started_at).isoformat(),
        duration_sec=call_duration(c),
        status=c.status,  # type: ignore[arg-type]
        transcript=[TranscriptMessageOut(id=f"m{m.id}", role=m.role, text=m.text, timestamp=as_utc(m.created_at).isoformat()) for m in c.messages],  # type: ignore[arg-type]
        outcome=c.outcome or c.error,
    )
