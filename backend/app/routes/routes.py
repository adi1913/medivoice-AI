"""REST API consumed by the React dashboard (prefix: /api)."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.routes.serializers import appointment_out, call_out, doctor_out, slot_out
from app.clock import now_local
from app.config import get_settings
from app.database import get_db
from app.errors import ValidationError
from app.schemas import AppointmentCreate, AppointmentOut, CallOut, DoctorOut, HealthOut, SlotOut
from app.services import clinic

router = APIRouter(prefix="/api")


@router.get("/health", response_model=HealthOut, tags=["system"])
def health(db: Session = Depends(get_db)) -> HealthOut:
    s = get_settings()
    try:
        db.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception:  # noqa: BLE001 - reported, not swallowed
        db_status = "error"
    errors = s.voice_config_errors()
    return HealthOut(
        status="ok",
        database=db_status,  # type: ignore[arg-type]
        voice_ready=not errors,
        voice_errors=errors,
        clinic=s.clinic_name,
        timezone=s.clinic_timezone,
        server_time=now_local().isoformat(),
    )


# ── Doctors ──


@router.get("/doctors", response_model=list[DoctorOut], response_model_by_alias=True, tags=["doctors"])
def list_doctors(db: Session = Depends(get_db)):
    return [doctor_out(d) for d in clinic.list_doctors(db)]


@router.get("/doctors/{doctor_id}", response_model=DoctorOut, response_model_by_alias=True, tags=["doctors"])
def get_doctor(doctor_id: str, db: Session = Depends(get_db)):
    return doctor_out(clinic.get_doctor(db, doctor_id))


@router.get("/doctors/{doctor_id}/availability", response_model=list[SlotOut], response_model_by_alias=True, tags=["doctors"])
def doctor_availability(doctor_id: str, date_: str | None = Query(default=None, alias="date", description="YYYY-MM-DD"), db: Session = Depends(get_db)):
    on = None
    if date_:
        try:
            on = date.fromisoformat(date_)
        except ValueError as exc:
            raise ValidationError("date must be YYYY-MM-DD") from exc
    return [slot_out(s) for s in clinic.available_slots(db, doctor_id, on)]


# ── Appointments ──


@router.get("/appointments", response_model=list[AppointmentOut], response_model_by_alias=True, tags=["appointments"])
def list_appointments(phone: str | None = Query(default=None, description="Filter to active appointments for this phone"), db: Session = Depends(get_db)):
    rows = clinic.find_active_appointments(db, phone) if phone else clinic.list_appointments(db)
    return [appointment_out(a) for a in rows]


@router.post("/appointments", response_model=AppointmentOut, response_model_by_alias=True, status_code=status.HTTP_201_CREATED, tags=["appointments"])
def create_appointment(body: AppointmentCreate, db: Session = Depends(get_db)):
    apt = clinic.book_appointment(db, phone_number=body.phone_number, doctor_id=body.doctor_id, slot_id=body.slot_id, source=body.source, reason=body.reason)
    return appointment_out(apt)


@router.delete("/appointments/{appointment_id}", response_model=AppointmentOut, response_model_by_alias=True, tags=["appointments"])
def cancel_appointment(
    appointment_id: str,
    phone: str | None = Query(default=None, description="If given, must match the phone the appointment was booked with"),
    db: Session = Depends(get_db),
):
    return appointment_out(clinic.cancel_appointment(db, appointment_id, phone_number=phone))


# ── Calls ──


@router.get("/calls", response_model=list[CallOut], response_model_by_alias=True, tags=["calls"])
def list_calls(db: Session = Depends(get_db)):
    return [call_out(c) for c in clinic.list_calls(db)]


@router.get("/calls/{call_id}", response_model=CallOut, response_model_by_alias=True, tags=["calls"])
def get_call(call_id: str, db: Session = Depends(get_db)):
    return call_out(clinic.get_call(db, call_id))


@router.get("/specialities", response_model=list[str], tags=["doctors"])
def specialities(db: Session = Depends(get_db)):
    return clinic.list_specialities(db)


