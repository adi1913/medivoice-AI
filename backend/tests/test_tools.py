"""Function-calling tools: availability, phone confirmation enforcement, booking, cancellation."""

from datetime import timedelta

import pytest

from app import database
from app.agent.session import CallState
from app.agent.tools import ClinicTools
from app.clock import today_local
from app.models import Appointment
from tests.conftest import OTHER_PHONE, PHONE


class Events(list):
    async def __call__(self, ev):
        self.append(ev)


@pytest.fixture()
def tools(db):
    ev = Events()
    t = ClinicTools(database.SessionLocal, CallState(), emit=ev)
    t.events = ev
    return t


async def confirm(t, phone=PHONE, turn=1):
    r = await t.register_phone_number(phone, user_turns=turn)
    assert r["ok"]
    r = await t.confirm_phone_number(True, user_turns=turn + 1)
    assert r["ok"] and r["status"] == "confirmed"
    return turn + 1


async def first_open(t, query="cardio"):
    tomorrow = (today_local() + timedelta(days=1)).isoformat()
    r = await t.check_doctor_availability(query, tomorrow)
    for d in r["doctors"]:
        if d["slots"]:
            return d["doctor_id"], d["slots"][0]["slot_id"]
    d = r["doctors"][0]
    r = await t.check_doctor_availability(d["doctor_name"], d["next_available_dates"][0])
    return r["doctors"][0]["doctor_id"], r["doctors"][0]["slots"][0]["slot_id"]


# ── availability ──

async def test_availability_by_speciality_and_name(tools):
    r = await tools.check_doctor_availability("cardiology")
    assert r["ok"] and r["doctors"][0]["speciality"] == "Cardiologist" and r["doctors"][0]["slots"]
    r = await tools.check_doctor_availability("Dr. Ananya")
    assert r["doctors"][0]["doctor_name"] == "Dr. Ananya Sharma"
    assert tools.events[-1]["type"] == "availability_checked"


async def test_availability_on_day_off_offers_next_dates(tools):
    r = await tools.check_doctor_availability("Ananya")
    works = set(r["doctors"][0]["works_on_days"])
    day = today_local() + timedelta(days=1)
    while day.strftime("%a") in works:
        day += timedelta(days=1)
    r = await tools.check_doctor_availability("Ananya", day.isoformat())
    d = r["doctors"][0]
    assert d["works_on_requested_day"] is False and d["slots"] == [] and d["next_available_dates"]


async def test_availability_unknown_doctor_and_bad_date(tools):
    r = await tools.check_doctor_availability("astrologer")
    assert not r["ok"] and r["code"] == "doctor_not_found" and r["specialities"]
    r = await tools.check_doctor_availability("cardio", "someday soon")
    assert r["code"] == "invalid_date"


# ── phone confirmation (enforced in code) ──

async def test_invalid_phone_rejected(tools):
    r = await tools.register_phone_number("12345", user_turns=1)
    assert not r["ok"] and r["code"] == "invalid_phone"


async def test_register_returns_readback(tools):
    r = await tools.register_phone_number("nine eight four eight zero two one three four five", user_turns=1)
    assert r["readback"] == "9 8 4 8 0 - 2 1 3 4 5" and r["status"] == "awaiting_caller_confirmation"


async def test_cannot_book_without_confirmation(tools):
    doc, slot = await first_open(tools)
    r = await tools.book_appointment(doc, slot, PHONE)
    assert r["code"] == "phone_not_confirmed"
    await tools.register_phone_number(PHONE, user_turns=1)
    r = await tools.book_appointment(doc, slot, PHONE)  # registered but not confirmed
    assert r["code"] == "phone_not_confirmed"


async def test_confirmation_requires_new_caller_turn(tools):
    await tools.register_phone_number(PHONE, user_turns=3)
    r = await tools.confirm_phone_number(True, user_turns=3)
    assert not r["ok"] and r["code"] == "awaiting_caller_reply"
    assert tools.state.confirmed_phone is None


async def test_confirm_without_register(tools):
    r = await tools.confirm_phone_number(True, user_turns=5)
    assert r["code"] == "no_pending_phone"


async def test_caller_rejects_readback(tools):
    await tools.register_phone_number(PHONE, user_turns=1)
    r = await tools.confirm_phone_number(False, user_turns=2)
    assert r["status"] == "rejected" and tools.state.confirmed_phone is None


async def test_book_with_different_number_than_confirmed(tools):
    await confirm(tools)
    doc, slot = await first_open(tools)
    r = await tools.book_appointment(doc, slot, OTHER_PHONE)
    assert r["code"] == "phone_mismatch_confirmed"


async def test_registering_new_number_revokes_confirmation(tools):
    await confirm(tools)
    await tools.register_phone_number(OTHER_PHONE, user_turns=5)
    assert tools.state.confirmed_phone is None


# ── booking ──

async def test_book_success_persists_and_emits(tools):
    await confirm(tools)
    doc, slot = await first_open(tools)
    r = await tools.book_appointment(doc, slot, PHONE, reason="chest pain")
    assert r["ok"] and r["status"] == "booked" and r["doctor_name"]
    with database.SessionLocal() as s:
        a = s.get(Appointment, r["appointment_id"])
        assert a.source == "voice" and a.phone_number == "+919848021345" and a.status == "confirmed"
    ev = tools.events[-1]
    assert ev["type"] == "appointment_booked" and ev["data"]["appointment_id"] == r["appointment_id"]


async def test_double_booking_via_tool_offers_alternatives(tools):
    await confirm(tools)
    doc, slot = await first_open(tools)
    assert (await tools.book_appointment(doc, slot, PHONE))["ok"]
    other = ClinicTools(database.SessionLocal, CallState())
    await confirm(other, OTHER_PHONE)
    r = await other.book_appointment(doc, slot, OTHER_PHONE)
    assert r["code"] == "slot_taken" and r["alternatives"] and all(a["slot_id"] != slot for a in r["alternatives"])


async def test_book_unknown_slot(tools):
    await confirm(tools)
    r = await tools.book_appointment("doc_ananya", "doc_ananya_1999-01-01_0900", PHONE)
    assert not r["ok"] and r["code"] == "not_found"


# ── cancellation ──

async def test_cancel_requires_confirmation(tools):
    r = await tools.cancel_appointment(PHONE, user_turns=1)
    assert r["code"] == "phone_not_confirmed"


async def test_cancel_lookup_none(tools):
    t = await confirm(tools)
    r = await tools.cancel_appointment(PHONE, user_turns=t)
    assert r["status"] == "no_appointments"


async def test_cancel_single_flow(tools):
    t = await confirm(tools)
    doc, slot = await first_open(tools)
    apt = await tools.book_appointment(doc, slot, PHONE)
    r = await tools.cancel_appointment(PHONE, user_turns=t)
    assert r["status"] == "needs_confirmation" and r["appointments"][0]["appointment_id"] == apt["appointment_id"]
    # same turn -> caller hasn't said yes yet
    r = await tools.cancel_appointment(PHONE, apt["appointment_id"], user_turns=t)
    assert r["code"] == "awaiting_caller_reply"
    r = await tools.cancel_appointment(PHONE, apt["appointment_id"], user_turns=t + 1)
    assert r["ok"] and r["status"] == "cancelled"
    assert tools.events[-1]["type"] == "appointment_cancelled"
    with database.SessionLocal() as s:
        assert s.get(Appointment, apt["appointment_id"]).status == "cancelled"


async def test_cancel_multiple_needs_selection_and_filter(tools):
    t = await confirm(tools)
    d1, s1 = await first_open(tools, "cardio")
    d2, s2 = await first_open(tools, "derma")
    a1 = await tools.book_appointment(d1, s1, PHONE)
    a2 = await tools.book_appointment(d2, s2, PHONE)
    assert a1["ok"] and a2["ok"], (a1, a2)
    r = await tools.cancel_appointment(PHONE, user_turns=t)
    assert r["status"] == "needs_selection" and len(r["appointments"]) == 2
    r = await tools.cancel_appointment(PHONE, doctor="derma", user_turns=t)
    assert r["status"] == "needs_confirmation" and r["appointments"][0]["appointment_id"] == a2["appointment_id"]


async def test_cancel_unlisted_or_other_callers_appointment(tools):
    other = ClinicTools(database.SessionLocal, CallState())
    await confirm(other, OTHER_PHONE)
    doc, slot = await first_open(other)
    theirs = await other.book_appointment(doc, slot, OTHER_PHONE)
    t = await confirm(tools)
    r = await tools.cancel_appointment(PHONE, theirs["appointment_id"], user_turns=t + 1)
    assert r["code"] == "not_presented"
    # even if the id were somehow presented, ownership is re-checked against the DB
    tools.state.listed_for_cancel[theirs["appointment_id"]] = t
    r = await tools.cancel_appointment(PHONE, theirs["appointment_id"], user_turns=t + 1)
    assert r["code"] == "phone_mismatch"
