"""Seed mock doctors (explicitly allowed by the assignment) and keep a rolling slot schedule.

Idempotent: safe to run on every start. Existing bookings are never touched;
only missing future slots are added.
"""

from __future__ import annotations

import logging
import random
import uuid
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.clock import as_utc, is_past, slot_instant, today_local, weekday_short
from app.config import get_settings
from app.models import Appointment, AppointmentSlot, Doctor, Speciality, utcnow

log = logging.getLogger("medivoice.seed")

SPECIALITIES = {
    "Cardiologist": "cardio,heart,chest pain,blood pressure,bp,palpitation",
    "Dermatologist": "derma,skin,rash,acne,hair,itching,pigmentation",
    "Neurologist": "neuro,headache,migraine,seizure,nerve,numbness,dizziness",
    "Orthopedic": "ortho,bone,knee,joint,back pain,spine,fracture,shoulder,sprain",
    "General Physician": "general,physician,fever,cold,cough,check up,checkup,gp,family doctor,infection",
}

DOCTORS = [
    dict(id="doc_ananya", name="Dr. Ananya Sharma", speciality="Cardiologist", experience_years=14, available_days="Mon,Tue,Thu,Fri",
         slot_times="09:00,09:30,10:00,10:30,11:00,14:00,14:30,15:00", qualification="MBBS, MD, DM (Cardiology) — AIIMS Delhi",
         room="Block A · Room 204", bio="Interventional cardiologist focused on preventive cardiac care and hypertension management."),
    dict(id="doc_rahul", name="Dr. Rahul Verma", speciality="Dermatologist", experience_years=9, available_days="Mon,Wed,Fri,Sat",
         slot_times="10:00,10:30,11:00,11:30,16:00,16:30,17:00", qualification="MBBS, MD (Dermatology) — KMC Manipal",
         room="Block B · Room 112", bio="Clinical and cosmetic dermatology: acne, eczema and pigmentation disorders."),
    dict(id="doc_priya", name="Dr. Priya Reddy", speciality="Neurologist", experience_years=12, available_days="Tue,Wed,Thu",
         slot_times="09:30,10:30,11:30,13:30,14:30,15:30", qualification="MBBS, MD, DM (Neurology) — NIMHANS",
         room="Block A · Room 310", bio="Migraine, epilepsy and movement disorders with long-term outpatient care."),
    dict(id="doc_arjun", name="Dr. Arjun Mehta", speciality="Orthopedic", experience_years=16, available_days="Mon,Tue,Wed,Thu,Sat",
         slot_times="08:30,09:00,09:30,10:00,12:00,15:00,15:30,16:00", qualification="MBBS, MS (Orthopaedics) — CMC Vellore",
         room="Block C · Room 021", bio="Sports injuries, joint replacement and spine rehabilitation."),
    dict(id="doc_sneha", name="Dr. Sneha Rao", speciality="General Physician", experience_years=7, available_days="Mon,Tue,Wed,Thu,Fri,Sat",
         slot_times="09:00,09:20,09:40,10:00,10:20,11:00,17:00,17:30,18:00", qualification="MBBS, MD (Internal Medicine) — Osmania Medical College",
         room="Block B · Room 001", bio="Primary care for fevers, infections, diabetes and routine check-ups."),
]

SAMPLE_PHONES = ["+919848021345", "+919963277810", "+919000451276", "+918123466091", "+919701038842", "+917013590217", "+918886614530", "+919440172268"]
SAMPLE_REASONS = ["Follow-up consultation", "Routine check-up", "Knee pain", "Skin rash", "Recurring migraine", "Fever and cough", "Lab report review"]


def slot_id(doctor_id: str, day: str, hhmm: str) -> str:
    return f"{doctor_id}_{day}_{hhmm.replace(':', '')}"


def seed_reference_data(db: Session) -> None:
    specs = {s.name: s for s in db.scalars(select(Speciality))}
    for name, keywords in SPECIALITIES.items():
        if name not in specs:
            specs[name] = Speciality(name=name, keywords=keywords)
            db.add(specs[name])
    db.flush()
    for d in DOCTORS:
        if db.get(Doctor, d["id"]) is None:
            db.add(Doctor(**{k: v for k, v in d.items() if k != "speciality"}, speciality_id=specs[d["speciality"]].id))
    db.commit()


def ensure_slots(db: Session, days_ahead: int | None = None, days_back: int = 3) -> int:
    """Create any missing slots from `days_back` ago to `days_ahead` in the future."""
    days_ahead = days_ahead if days_ahead is not None else get_settings().schedule_days_ahead
    existing = set(db.scalars(select(AppointmentSlot.id)))
    created = 0
    today = today_local()
    for doctor in db.scalars(select(Doctor)):
        for offset in range(-days_back, days_ahead + 1):
            day = today + timedelta(days=offset)
            if weekday_short(day) not in doctor.available_days_list:
                continue
            ds = day.isoformat()
            for t in doctor.slot_times.split(","):
                sid = slot_id(doctor.id, ds, t)
                if sid in existing:
                    continue
                db.add(AppointmentSlot(id=sid, doctor_id=doctor.id, date=ds, time=t, starts_at=slot_instant(ds, t), status="available"))
                created += 1
    db.commit()
    return created


def seed_sample_appointments(db: Session) -> int:
    """A handful of realistic bookings so the dashboard isn't empty on first run (only on an empty DB)."""
    if db.scalar(select(func.count()).select_from(Appointment)):
        return 0
    rng = random.Random(42)
    slots = list(db.scalars(select(AppointmentSlot).order_by(AppointmentSlot.starts_at)))
    chosen = [s for s in slots if rng.random() < 0.22]
    for i, s in enumerate(chosen):
        past = is_past(s.date, s.time)
        status = ("completed" if rng.random() < 0.88 else "cancelled") if past else ("confirmed" if rng.random() < 0.9 else "cancelled")
        if status != "cancelled":
            s.status = "booked"
        created = min(utcnow(), as_utc(s.starts_at)) - timedelta(hours=rng.randint(2, 96))
        db.add(Appointment(
            id=f"apt_{uuid.uuid4().hex[:12]}", phone_number=SAMPLE_PHONES[i % len(SAMPLE_PHONES)], doctor_id=s.doctor_id, slot_id=s.id,
            date=s.date, time=s.time, status=status, source="voice" if rng.random() < 0.7 else "dashboard",
            reason=rng.choice(SAMPLE_REASONS), created_at=created, cancelled_at=created + timedelta(hours=1) if status == "cancelled" else None,
        ))
    db.commit()
    return len(chosen)


def run_seed(db: Session) -> None:
    seed_reference_data(db)
    created = ensure_slots(db)
    samples = seed_sample_appointments(db) if get_settings().seed_sample_appointments else 0
    log.info("Seed complete: %d new slots, %d sample appointments", created, samples)
