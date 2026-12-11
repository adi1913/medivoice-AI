"""Clinic business logic, shared by the REST API and the voice agent's tools.

Keeping this in one place guarantees the dashboard and the AI receptionist
enforce the same rules (slot ownership, double-booking, phone matching).
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.clock import as_utc, is_past, today_local
from app.errors import ConflictError, ForbiddenError, NotFoundError, ValidationError
from app.models import ACTIVE_APPOINTMENT_STATUSES, Appointment, AppointmentSlot, CallSession, Doctor, Speciality, TranscriptMessage, utcnow
from app.phone import normalize_phone

# ───────────────────────────── Doctors ─────────────────────────────


def list_doctors(db: Session) -> list[Doctor]:
    return list(db.scalars(select(Doctor).options(selectinload(Doctor.slots)).order_by(Doctor.name)).unique())


def get_doctor(db: Session, doctor_id: str) -> Doctor:
    doc = db.scalar(select(Doctor).options(selectinload(Doctor.slots)).where(Doctor.id == doctor_id))
    if not doc:
        raise NotFoundError(f"No doctor with id '{doctor_id}'.")
    return doc


def _norm(s: str) -> str:
    return re.sub(r"[^a-z ]", " ", s.lower()).strip()


def find_doctors(db: Session, query: str | None) -> list[Doctor]:
    """Match a spoken doctor name or speciality ('Dr. Sharma', 'cardiologist', 'heart doctor')."""
    doctors = list_doctors(db)
    if not query or not query.strip():
        return doctors
    q = _norm(query)
    q_words = {w for w in q.split() if w not in {"dr", "doctor", "the", "a", "an", "specialist", "with"} and len(w) > 2}

    # 1) Name match (any distinctive name part)
    by_name = [d for d in doctors if q_words & set(_norm(d.name).split())]
    if by_name:
        return by_name

    # 2) Speciality name / stem / keyword match
    def spec_match(d: Doctor) -> bool:
        spec = _norm(d.speciality.name)
        stem = spec[:5]
        if spec in q or (len(stem) >= 5 and stem in q):
            return True
        keywords = [k.strip() for k in d.speciality.keywords.split(",") if k.strip()]
        return any(k in q for k in keywords)

    return [d for d in doctors if spec_match(d)]


def list_specialities(db: Session) -> list[str]:
    return list(db.scalars(select(Speciality.name).order_by(Speciality.name)))


@dataclass
class DoctorAvailability:
    doctor: Doctor
    date: str | None  # the date the slots below belong to
    requested_date: str | None
    slots: list[AppointmentSlot]
    works_on_requested_day: bool | None
    next_dates: list[str]


def future_available_slots(doctor: Doctor) -> list[AppointmentSlot]:
    return [s for s in doctor.slots if s.status == "available" and not is_past(s.date, s.time)]


def availability_for(doctor: Doctor, requested: date | None) -> DoctorAvailability:
    """Open slots on the requested date, or on the next date that has any."""
    open_slots = future_available_slots(doctor)
    dates = sorted({s.date for s in open_slots})
    req = requested.isoformat() if requested else None
    works = None
    target = None
    if req:
        works = requested.strftime("%a") in doctor.available_days_list
        if req in dates:
            target = req
    if target is None and not req:
        target = dates[0] if dates else None
    slots = [s for s in open_slots if s.date == target] if target else []
    return DoctorAvailability(
        doctor=doctor,
        date=target,
        requested_date=req,
        slots=slots,
        works_on_requested_day=works,
        next_dates=[d for d in dates if d != target and (req is None or d > req)][:3],
    )


def available_slots(db: Session, doctor_id: str, on: date | None = None) -> list[AppointmentSlot]:
    doc = get_doctor(db, doctor_id)
    slots = future_available_slots(doc)
    return [s for s in slots if on is None or s.date == on.isoformat()]


# ───────────────────────────── Appointments ─────────────────────────────


def refresh_completed(db: Session) -> None:
    """Appointments whose time has passed become 'completed'."""
    now = datetime.now(timezone.utc)
    rows = db.scalars(
        select(Appointment).join(AppointmentSlot).where(Appointment.status.in_(ACTIVE_APPOINTMENT_STATUSES), AppointmentSlot.starts_at <= now)
    ).all()
    for a in rows:
        a.status = "completed"
    if rows:
        db.commit()


def list_appointments(db: Session) -> list[Appointment]:
    refresh_completed(db)
    return list(db.scalars(select(Appointment).order_by(Appointment.date, Appointment.time)).unique())


def get_appointment(db: Session, appointment_id: str) -> Appointment:
    apt = db.get(Appointment, appointment_id)
    if not apt:
        raise NotFoundError(f"No appointment with id '{appointment_id}'.")
    return apt


def book_appointment(
    db: Session,
    *,
    phone_number: str,
    doctor_id: str,
    slot_id: str,
    source: str = "dashboard",
    reason: str | None = None,
    call_session_id: str | None = None,
) -> Appointment:
    phone = normalize_phone(phone_number)
    doctor = db.get(Doctor, doctor_id)
    if not doctor:
        raise NotFoundError(f"No doctor with id '{doctor_id}'.")
    slot = db.get(AppointmentSlot, slot_id)
    if not slot:
        raise NotFoundError(f"Slot '{slot_id}' does not exist.")
    if slot.doctor_id != doctor_id:
        raise ValidationError(f"Slot '{slot_id}' belongs to a different doctor.", code="slot_doctor_mismatch")
    if is_past(slot.date, slot.time):
        raise ValidationError("That time has already passed. Please choose a future slot.", code="slot_in_past")

    # Same caller can't hold two active appointments at the exact same time.
    clash = db.scalar(
        select(Appointment).where(
            Appointment.phone_number == phone,
            Appointment.date == slot.date,
            Appointment.time == slot.time,
            Appointment.status.in_(ACTIVE_APPOINTMENT_STATUSES),
        )
    )
    if clash:
        raise ConflictError("This phone number already has an appointment at that exact time.", code="caller_time_clash")

    # Atomic claim: only succeeds if the slot is still available (prevents races / double booking).
    claimed = db.execute(
        update(AppointmentSlot).where(AppointmentSlot.id == slot_id, AppointmentSlot.status == "available").values(status="booked")
    ).rowcount
    if claimed != 1:
        db.rollback()
        raise ConflictError("Sorry, that slot has just been booked. Please choose another time.", code="slot_taken")

    apt = Appointment(
        id=f"apt_{uuid.uuid4().hex[:12]}",
        phone_number=phone,
        doctor_id=doctor_id,
        slot_id=slot_id,
        date=slot.date,
        time=slot.time,
        status="confirmed",
        source=source,
        reason=reason,
        call_session_id=call_session_id,
    )
    db.add(apt)
    try:
        db.commit()
    except IntegrityError as exc:  # partial unique index tripped by a concurrent writer
        db.rollback()
        raise ConflictError("Sorry, that slot has just been booked. Please choose another time.", code="slot_taken") from exc
    db.refresh(apt)
    return apt


def find_active_appointments(db: Session, phone_number: str) -> list[Appointment]:
    phone = normalize_phone(phone_number)
    refresh_completed(db)
    return list(
        db.scalars(
            select(Appointment)
            .where(Appointment.phone_number == phone, Appointment.status.in_(ACTIVE_APPOINTMENT_STATUSES))
            .order_by(Appointment.date, Appointment.time)
        ).unique()
    )


def cancel_appointment(db: Session, appointment_id: str, *, phone_number: str | None = None) -> Appointment:
    """Cancel and release the slot. If `phone_number` is given it must own the appointment."""
    apt = get_appointment(db, appointment_id)
    if phone_number is not None and apt.phone_number != normalize_phone(phone_number):
        raise ForbiddenError("That appointment is not booked under this phone number.", code="phone_mismatch")
    if apt.status == "cancelled":
        raise ConflictError("This appointment is already cancelled.", code="already_cancelled")
    if apt.status == "completed" or is_past(apt.date, apt.time):
        raise ConflictError("Past or completed appointments can't be cancelled.", code="already_completed")
    apt.status = "cancelled"
    apt.cancelled_at = utcnow()
    slot = db.get(AppointmentSlot, apt.slot_id)
    if slot:
        slot.status = "available"
    db.commit()
    db.refresh(apt)
    return apt


# ───────────────────────────── Calls ─────────────────────────────


def create_call(db: Session) -> CallSession:
    call = CallSession(id=f"call_{uuid.uuid4().hex[:12]}", status="in_progress")
    db.add(call)
    db.commit()
    return call


def add_transcript(db: Session, call_id: str, role: str, text: str) -> TranscriptMessage | None:
    text = (text or "").strip()
    if not text:
        return None
    msg = TranscriptMessage(call_id=call_id, role=role, text=text)
    db.add(msg)
    db.commit()
    return msg


def update_call(db: Session, call_id: str, **fields) -> None:
    call = db.get(CallSession, call_id)
    if not call:
        return
    for k, v in fields.items():
        setattr(call, k, v)
    db.commit()


def finish_call(db: Session, call_id: str, *, error: str | None = None) -> CallSession | None:
    call = db.get(CallSession, call_id)
    if not call:
        return None
    call.ended_at = utcnow()
    has_user_turn = any(m.role == "user" for m in call.messages)
    if error:
        call.status = "failed"
        call.error = error
    elif call.connected_at is None:
        call.status = "failed"
    elif not has_user_turn:
        call.status = "missed"
        call.outcome = call.outcome or "Caller did not speak"
    else:
        call.status = "completed"
        call.outcome = call.outcome or "Enquiry"
    db.commit()
    return call


def list_calls(db: Session, limit: int = 200) -> list[CallSession]:
    return list(db.scalars(select(CallSession).options(selectinload(CallSession.messages)).order_by(CallSession.started_at.desc()).limit(limit)))


def get_call(db: Session, call_id: str) -> CallSession:
    call = db.scalar(select(CallSession).options(selectinload(CallSession.messages)).where(CallSession.id == call_id))
    if not call:
        raise NotFoundError(f"No call with id '{call_id}'.")
    return call


def call_duration(call: CallSession) -> int:
    if not call.connected_at:
        return 0
    end = as_utc(call.ended_at) if call.ended_at else datetime.now(timezone.utc)
    return max(0, int((end - as_utc(call.connected_at)).total_seconds()))


def schedule_window() -> tuple[str, str]:
    t = today_local()
    return (t - timedelta(days=3)).isoformat(), (t + timedelta(days=30)).isoformat()
