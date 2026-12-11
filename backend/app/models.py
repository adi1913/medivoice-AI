"""Database models: specialities, doctors, slots, appointments, call sessions, transcripts."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


ACTIVE_APPOINTMENT_STATUSES = ("confirmed", "pending")


class Speciality(Base):
    __tablename__ = "specialities"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    # Comma-separated words a caller might use ("heart,chest pain,bp")
    keywords: Mapped[str] = mapped_column(Text, default="")

    doctors: Mapped[list[Doctor]] = relationship(back_populates="speciality")


class Doctor(Base):
    __tablename__ = "doctors"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    speciality_id: Mapped[int] = mapped_column(ForeignKey("specialities.id"))
    experience_years: Mapped[int] = mapped_column(Integer)
    available_days: Mapped[str] = mapped_column(String(40))  # "Mon,Tue,Thu"
    slot_times: Mapped[str] = mapped_column(Text)  # "09:00,09:30,..." template used to generate slots
    qualification: Mapped[str | None] = mapped_column(String(200))
    room: Mapped[str | None] = mapped_column(String(80))
    bio: Mapped[str | None] = mapped_column(Text)

    speciality: Mapped[Speciality] = relationship(back_populates="doctors", lazy="joined")
    slots: Mapped[list[AppointmentSlot]] = relationship(back_populates="doctor", order_by="AppointmentSlot.starts_at")

    @property
    def available_days_list(self) -> list[str]:
        return [d for d in self.available_days.split(",") if d]


class AppointmentSlot(Base):
    __tablename__ = "appointment_slots"
    __table_args__ = (
        UniqueConstraint("doctor_id", "date", "time", name="uq_slot_doctor_date_time"),
        Index("ix_slot_doctor_date", "doctor_id", "date"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    doctor_id: Mapped[str] = mapped_column(ForeignKey("doctors.id"))
    date: Mapped[str] = mapped_column(String(10))  # YYYY-MM-DD (clinic local)
    time: Mapped[str] = mapped_column(String(5))  # HH:MM 24h (clinic local)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))  # absolute instant (UTC)
    status: Mapped[str] = mapped_column(String(12), default="available")  # available | booked

    doctor: Mapped[Doctor] = relationship(back_populates="slots")


class Appointment(Base):
    __tablename__ = "appointments"
    __table_args__ = (
        # Database-level double-booking guard: only one ACTIVE appointment per slot.
        Index(
            "uq_active_appointment_per_slot",
            "slot_id",
            unique=True,
            sqlite_where=text("status IN ('confirmed','pending')"),
        ),
        Index("ix_appointment_phone", "phone_number"),
    )

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    phone_number: Mapped[str] = mapped_column(String(20))  # normalised "+91XXXXXXXXXX"
    doctor_id: Mapped[str] = mapped_column(ForeignKey("doctors.id"))
    slot_id: Mapped[str] = mapped_column(ForeignKey("appointment_slots.id"))
    date: Mapped[str] = mapped_column(String(10))
    time: Mapped[str] = mapped_column(String(5))
    status: Mapped[str] = mapped_column(String(12), default="confirmed")
    source: Mapped[str] = mapped_column(String(12), default="voice")  # voice | dashboard
    reason: Mapped[str | None] = mapped_column(String(200))
    call_session_id: Mapped[str | None] = mapped_column(ForeignKey("call_sessions.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    doctor: Mapped[Doctor] = relationship(lazy="joined")
    slot: Mapped[AppointmentSlot] = relationship()


class CallSession(Base):
    __tablename__ = "call_sessions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    phone_number: Mapped[str | None] = mapped_column(String(20))  # set once the caller confirms it
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    connected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(12), default="in_progress")  # in_progress|completed|failed|missed
    outcome: Mapped[str | None] = mapped_column(String(120))
    error: Mapped[str | None] = mapped_column(Text)

    messages: Mapped[list[TranscriptMessage]] = relationship(
        back_populates="call", order_by="TranscriptMessage.id", cascade="all, delete-orphan"
    )


class TranscriptMessage(Base):
    __tablename__ = "transcript_messages"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    call_id: Mapped[str] = mapped_column(ForeignKey("call_sessions.id"), index=True)
    role: Mapped[str] = mapped_column(String(12))  # user | assistant
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    call: Mapped[CallSession] = relationship(back_populates="messages")
