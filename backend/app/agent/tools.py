"""Gemini function-calling tools for the voice receptionist.

`ClinicTools` holds the logic and is independent of Pipecat so it can be unit-tested
directly. `register_tools()` wires it into a Pipecat LLM service.

Phone confirmation is enforced here, not only in the prompt:
  register_phone_number  -> validates + returns the readback, marks the number *pending*
  confirm_phone_number   -> only accepted after a NEW caller turn since registration
  book/cancel            -> rejected unless the phone matches the *confirmed* number
A cancel additionally requires that the appointment was first presented to the
caller (lookup) and that the caller spoke again before the cancel executes.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from typing import Any

from sqlalchemy.orm import Session

from app.agent.session import CallState
from app.clock import parse_requested_date
from app.errors import DomainError
from app.models import Appointment
from app.phone import display_phone, last4, normalize_phone, spoken_readback
from app.services import clinic

log = logging.getLogger("medivoice.tools")

EventSink = Callable[[dict[str, Any]], Awaitable[None]]


def _fmt_time(hhmm: str) -> str:
    h, m = map(int, hhmm.split(":"))
    suffix = "AM" if h < 12 else "PM"
    return f"{(h % 12) or 12}:{m:02d} {suffix}"


def _apt_summary(a: Appointment) -> dict[str, Any]:
    return {
        "appointment_id": a.id,
        "doctor_name": a.doctor.name,
        "speciality": a.doctor.speciality.name,
        "date": a.date,
        "time": _fmt_time(a.time),
        "status": a.status,
    }


def _fail(error: str, code: str = "error", **extra: Any) -> dict[str, Any]:
    return {"ok": False, "error": error, "code": code, **extra}


class ClinicTools:
    def __init__(self, session_factory: Callable[[], Session], state: CallState, emit: EventSink | None = None):
        self._session_factory = session_factory
        self.state = state
        self._emit = emit

    async def _send(self, event_type: str, data: dict[str, Any]) -> None:
        if self._emit is None:
            return
        try:
            await self._emit({"type": event_type, "data": data})
        except Exception:  # the booking is committed; a UI notification failure must not undo it
            log.exception("Failed to send %s event to client", event_type)

    def _phone_gate(self, phone_number: str) -> tuple[str | None, dict[str, Any] | None]:
        try:
            phone = normalize_phone(phone_number)
        except DomainError as exc:
            return None, _fail(exc.message, exc.code)
        if not self.state.confirmed_phone:
            return None, _fail(
                "The caller's phone number has not been confirmed. Ask for it, call register_phone_number, "
                "read it back and get a yes, then call confirm_phone_number.",
                "phone_not_confirmed",
            )
        if phone != self.state.confirmed_phone:
            return None, _fail(
                f"This number does not match the confirmed number ending {last4(self.state.confirmed_phone)}. "
                "If the caller wants a different number, register and confirm it first.",
                "phone_mismatch_confirmed",
            )
        return phone, None

    # ───────────────────────── check_doctor_availability ─────────────────────────

    async def check_doctor_availability(self, doctor: str | None = None, date: str | None = None) -> dict[str, Any]:
        requested = parse_requested_date(date) if date else None
        if date and requested is None:
            return _fail(f"Could not understand the date '{date}'. Use YYYY-MM-DD.", "invalid_date")
        with self._session_factory() as db:
            doctors = clinic.find_doctors(db, doctor)
            if not doctors:
                return _fail(
                    f"No doctor or speciality matches '{doctor}'.",
                    "doctor_not_found",
                    specialities=clinic.list_specialities(db),
                )
            results = []
            for d in doctors[:4]:
                av = clinic.availability_for(d, requested)
                results.append(
                    {
                        "doctor_id": d.id,
                        "doctor_name": d.name,
                        "speciality": d.speciality.name,
                        "works_on_days": d.available_days_list,
                        "works_on_requested_day": av.works_on_requested_day,
                        "date": av.date,
                        "slots": [{"slot_id": s.id, "time": _fmt_time(s.time)} for s in av.slots],
                        "next_available_dates": av.next_dates,
                    }
                )
        await self._send(
            "availability_checked",
            {"doctor_name": results[0]["doctor_name"], "speciality": results[0]["speciality"], "date": results[0]["date"]},
        )
        return {"ok": True, "requested_date": requested.isoformat() if requested else None, "doctors": results}

    # ───────────────────────── phone confirmation ─────────────────────────

    async def register_phone_number(self, phone_number: str, *, user_turns: int) -> dict[str, Any]:
        try:
            phone = normalize_phone(phone_number)
        except DomainError as exc:
            return _fail(exc.message, exc.code)
        self.state.pending_phone = phone
        self.state.pending_at_user_turn = user_turns
        if self.state.confirmed_phone != phone:
            self.state.confirmed_phone = None
            self.state.listed_for_cancel.clear()
        return {
            "ok": True,
            "status": "awaiting_caller_confirmation",
            "readback": spoken_readback(phone),
            "instruction": "Read this full number back to the caller digit by digit and ask if it is correct. "
            "Wait for their answer before calling confirm_phone_number.",
        }

    async def confirm_phone_number(self, confirmed: bool, *, user_turns: int) -> dict[str, Any]:
        if not self.state.pending_phone:
            return _fail("No number is waiting for confirmation. Call register_phone_number first.", "no_pending_phone")
        if user_turns <= self.state.pending_at_user_turn:
            return _fail(
                "The caller has not answered yet. Read the number back and wait for their reply.", "awaiting_caller_reply"
            )
        if not confirmed:
            self.state.pending_phone = None
            self.state.pending_at_user_turn = -1
            return {"ok": True, "status": "rejected", "instruction": "Ask the caller to say their number again."}
        self.state.confirmed_phone = self.state.pending_phone
        self.state.pending_phone = None
        if self.state.call_id:
            with self._session_factory() as db:
                clinic.update_call(db, self.state.call_id, phone_number=self.state.confirmed_phone)
        return {"ok": True, "status": "confirmed", "phone_number": display_phone(self.state.confirmed_phone)}

    # ───────────────────────── book_appointment ─────────────────────────

    async def book_appointment(
        self, doctor_id: str, slot_id: str, phone_number: str, reason: str | None = None
    ) -> dict[str, Any]:
        phone, err = self._phone_gate(phone_number)
        if err:
            return err
        with self._session_factory() as db:
            try:
                apt = clinic.book_appointment(
                    db,
                    phone_number=phone,
                    doctor_id=doctor_id,
                    slot_id=slot_id,
                    source="voice",
                    reason=reason,
                    call_session_id=self.state.call_id,
                )
            except DomainError as exc:
                extra: dict[str, Any] = {}
                if exc.code in {"slot_taken", "slot_in_past"}:
                    try:
                        doc = clinic.get_doctor(db, doctor_id)
                        alts = clinic.future_available_slots(doc)[:3]
                        extra["alternatives"] = [{"slot_id": s.id, "date": s.date, "time": _fmt_time(s.time)} for s in alts]
                    except DomainError:
                        pass
                return _fail(exc.message, exc.code, **extra)
            summary = _apt_summary(apt)
            if self.state.call_id:
                clinic.update_call(db, self.state.call_id, outcome=f"Booked {apt.doctor.name} {apt.date} {apt.time}")
        self.state.booked_ids.append(apt.id)
        await self._send("appointment_booked", {**summary, "time": apt.time})
        return {"ok": True, **summary, "status": "booked", "phone_number": display_phone(phone)}

    # ───────────────────────── cancel_appointment ─────────────────────────

    async def cancel_appointment(
        self,
        phone_number: str,
        appointment_id: str | None = None,
        doctor: str | None = None,
        date: str | None = None,
        *,
        user_turns: int,
    ) -> dict[str, Any]:
        phone, err = self._phone_gate(phone_number)
        if err:
            return err
        with self._session_factory() as db:
            if not appointment_id:
                apts = clinic.find_active_appointments(db, phone)
                if doctor:
                    q = doctor.lower().replace("dr.", "").replace("dr ", "").strip()
                    apts = [a for a in apts if q in a.doctor.name.lower() or q in a.doctor.speciality.name.lower()] or apts
                if date:
                    d = parse_requested_date(date)
                    if d:
                        apts = [a for a in apts if a.date == d.isoformat()] or apts
                if not apts:
                    return {"ok": True, "status": "no_appointments", "message": "No upcoming appointments under this number."}
                for a in apts:
                    self.state.listed_for_cancel[a.id] = user_turns
                found = [_apt_summary(a) for a in apts]
                return {
                    "ok": True,
                    "status": "needs_selection" if len(found) > 1 else "needs_confirmation",
                    "appointments": found,
                    "instruction": (
                        "Ask the caller which appointment to cancel."
                        if len(found) > 1
                        else "Describe this appointment and ask the caller to confirm the cancellation."
                    )
                    + " After they say yes, call cancel_appointment again with its appointment_id.",
                }

            listed_turn = self.state.listed_for_cancel.get(appointment_id)
            if listed_turn is None:
                return _fail(
                    "Look up the caller's appointments first (call cancel_appointment without appointment_id) "
                    "and confirm the right one with them.",
                    "not_presented",
                )
            if user_turns <= listed_turn:
                return _fail("The caller has not confirmed the cancellation yet. Ask and wait for their yes.", "awaiting_caller_reply")
            try:
                apt = clinic.cancel_appointment(db, appointment_id, phone_number=phone)
            except DomainError as exc:
                return _fail(exc.message, exc.code)
            summary = _apt_summary(apt)
            if self.state.call_id:
                clinic.update_call(db, self.state.call_id, outcome=f"Cancelled {apt.doctor.name} {apt.date} {apt.time}")
        self.state.listed_for_cancel.pop(appointment_id, None)
        self.state.cancelled_ids.append(appointment_id)
        await self._send("appointment_cancelled", {**summary, "time": apt.time})
        return {"ok": True, **summary, "status": "cancelled"}


# ───────────────────────── Schemas + Pipecat wiring ─────────────────────────


def tool_schemas():
    from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
    from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema

    return ToolsSchema(
        standard_tools=[
            FunctionSchema(
                name="check_doctor_availability",
                description="Find doctors by name or speciality (or symptom-mapped speciality) and return their open "
                "appointment slots on a date, or the next available date. Call before offering any time.",
                properties={
                    "doctor": {"type": "string", "description": "Doctor name or speciality, e.g. 'Dr. Mehta' or 'cardiology'."},
                    "date": {"type": "string", "description": "Requested date as YYYY-MM-DD. Omit for the next available."},
                },
                required=["doctor"],
            ),
            FunctionSchema(
                name="register_phone_number",
                description="Validate the mobile number the caller just spoke and get the digit-by-digit readback. "
                "The number is NOT confirmed until the caller says yes and confirm_phone_number is called.",
                properties={"phone_number": {"type": "string", "description": "The number exactly as the caller said it."}},
                required=["phone_number"],
            ),
            FunctionSchema(
                name="confirm_phone_number",
                description="Record the caller's answer after you read their number back. Only call after they reply.",
                properties={"confirmed": {"type": "boolean", "description": "true if the caller said the number is correct."}},
                required=["confirmed"],
            ),
            FunctionSchema(
                name="book_appointment",
                description="Book a slot. Requires the caller's confirmed phone number. Checks the slot is still free "
                "and prevents double booking.",
                properties={
                    "doctor_id": {"type": "string", "description": "doctor_id from check_doctor_availability."},
                    "slot_id": {"type": "string", "description": "slot_id from check_doctor_availability."},
                    "phone_number": {"type": "string", "description": "The confirmed phone number."},
                    "reason": {"type": "string", "description": "Optional short reason for the visit."},
                },
                required=["doctor_id", "slot_id", "phone_number"],
            ),
            FunctionSchema(
                name="cancel_appointment",
                description="Cancel an appointment for the confirmed phone number. First call WITHOUT appointment_id to "
                "look up and present matching appointments; after the caller confirms, call again WITH appointment_id.",
                properties={
                    "phone_number": {"type": "string", "description": "The confirmed phone number."},
                    "appointment_id": {"type": "string", "description": "Only after the caller confirmed which one to cancel."},
                    "doctor": {"type": "string", "description": "Optional doctor name/speciality to narrow the lookup."},
                    "date": {"type": "string", "description": "Optional YYYY-MM-DD to narrow the lookup."},
                },
                required=["phone_number"],
            ),
        ]
    )


def count_user_turns(context: Any) -> int:
    """Number of caller messages in the LLM context (spoken or typed)."""
    if context is None:
        return 0
    try:
        msgs = context.get_messages()
    except Exception:
        log.exception("Could not read LLM context messages")
        return 0
    return sum(1 for m in msgs if isinstance(m, dict) and m.get("role") == "user")


def register_tools(llm: Any, tools: ClinicTools) -> None:
    """Register every tool handler on a Pipecat LLM service."""

    def wrap(name: str, needs_turns: bool):
        method = getattr(tools, name)

        async def handler(params) -> None:
            args = dict(params.arguments or {})
            try:
                if needs_turns:
                    result = await method(**args, user_turns=count_user_turns(params.context))
                else:
                    result = await method(**args)
            except TypeError as exc:  # bad/missing arguments from the model
                log.warning("Tool %s called with bad arguments %s: %s", name, args, exc)
                result = _fail(f"Invalid arguments: {exc}", "bad_arguments")
            except Exception:
                log.exception("Tool %s failed", name)
                result = _fail("An internal error occurred. Apologise and offer to try again.", "internal_error")
            log.info("tool %s(%s) -> %s", name, args, {k: result.get(k) for k in ("ok", "status", "code")})
            await params.result_callback(result)

        return handler

    for name, needs_turns in (
        ("check_doctor_availability", False),
        ("register_phone_number", True),
        ("confirm_phone_number", True),
        ("book_appointment", False),
        ("cancel_appointment", True),
    ):
        llm.register_function(name, wrap(name, needs_turns), cancel_on_interruption=False)
