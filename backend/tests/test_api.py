"""REST API: listing, availability, booking rules, cancellation, persistence, errors."""

from app import database
from app.seed import run_seed
from tests.conftest import OTHER_PHONE, PHONE


def book(client, doctor_id, slot_id, phone=PHONE):
    return client.post("/api/appointments", json={"phoneNumber": phone, "doctorId": doctor_id, "slotId": slot_id})


def test_health_reports_missing_keys(client):
    r = client.get("/api/health").json()
    assert r["status"] == "ok" and r["database"] == "ok"
    assert r["voice_ready"] is False
    assert any("GEMINI_API_KEY" in e for e in r["voice_errors"])
    assert any("ELEVENLABS_API_KEY" in e for e in r["voice_errors"])


def test_list_doctors_from_db(client):
    docs = client.get("/api/doctors").json()
    assert len(docs) == 5
    d = docs[0]
    assert {"id", "name", "speciality", "experience", "availableDays", "slots"} <= d.keys()
    assert d["slots"] and {"id", "doctorId", "date", "time", "status"} <= d["slots"][0].keys()


def test_get_doctor_and_404(client):
    docs = client.get("/api/doctors").json()
    assert client.get(f"/api/doctors/{docs[0]['id']}").json()["name"] == docs[0]["name"]
    r = client.get("/api/doctors/doc_missing")
    assert r.status_code == 404 and r.json()["code"] == "not_found"


def test_availability_filters_and_validates(client, future_slot):
    doc_id, slot = future_slot()
    on_day = client.get(f"/api/doctors/{doc_id}/availability", params={"date": slot["date"]}).json()
    assert on_day and all(s["date"] == slot["date"] and s["status"] == "available" for s in on_day)
    assert client.get(f"/api/doctors/{doc_id}/availability", params={"date": "26-11-2026"}).status_code == 422


def test_book_success_marks_slot_booked(client, future_slot):
    doc_id, slot = future_slot()
    r = book(client, doc_id, slot["id"])
    assert r.status_code == 201, r.text
    apt = r.json()
    assert apt["status"] == "confirmed" and apt["phoneNumber"] == "+91 98480 21345" and apt["createdAt"]
    avail_ids = {s["id"] for s in client.get(f"/api/doctors/{doc_id}/availability").json()}
    assert slot["id"] not in avail_ids
    assert any(a["id"] == apt["id"] for a in client.get("/api/appointments").json())


def test_invalid_booking_requests(client, future_slot):
    doc_id, slot = future_slot()
    r = book(client, doc_id, slot["id"], phone="12345")
    assert r.status_code == 422 and r.json()["code"] == "invalid_phone"
    assert book(client, doc_id, "no_such_slot").status_code == 404
    assert book(client, "doc_missing", slot["id"]).status_code == 404
    other_doc = next(d["id"] for d in client.get("/api/doctors").json() if d["id"] != doc_id)
    r = book(client, other_doc, slot["id"])
    assert r.status_code == 422 and r.json()["code"] == "slot_doctor_mismatch"
    assert client.post("/api/appointments", json={"doctorId": doc_id}).status_code == 422


def test_double_booking_rejected(client, future_slot):
    doc_id, slot = future_slot()
    assert book(client, doc_id, slot["id"]).status_code == 201
    r = book(client, doc_id, slot["id"], phone=OTHER_PHONE)
    assert r.status_code == 409 and r.json()["code"] == "slot_taken"


def test_past_slot_rejected(client):
    from app.clock import today_local
    from app.models import AppointmentSlot

    with database.SessionLocal() as s:
        past = s.query(AppointmentSlot).filter(AppointmentSlot.date < today_local().isoformat(), AppointmentSlot.status == "available").first()
    assert past is not None
    r = book(client, past.doctor_id, past.id)
    assert r.status_code == 422 and r.json()["code"] == "slot_in_past"


def test_cancel_flow(client, future_slot):
    doc_id, slot = future_slot()
    apt = book(client, doc_id, slot["id"]).json()
    r = client.delete(f"/api/appointments/{apt['id']}")
    assert r.status_code == 200 and r.json()["status"] == "cancelled" and r.json()["cancelledAt"]
    assert slot["id"] in {s["id"] for s in client.get(f"/api/doctors/{doc_id}/availability").json()}
    r = client.delete(f"/api/appointments/{apt['id']}")
    assert r.status_code == 409 and r.json()["code"] == "already_cancelled"
    assert client.delete("/api/appointments/apt_missing").status_code == 404


def test_cancel_with_wrong_phone_forbidden(client, future_slot):
    doc_id, slot = future_slot()
    apt = book(client, doc_id, slot["id"]).json()
    r = client.delete(f"/api/appointments/{apt['id']}", params={"phone": OTHER_PHONE})
    assert r.status_code == 403 and r.json()["code"] == "phone_mismatch"
    assert client.delete(f"/api/appointments/{apt['id']}", params={"phone": PHONE}).status_code == 200


def test_multiple_appointments_per_phone(client, future_slot):
    d1, s1 = future_slot()
    d2, s2 = future_slot(skip=1)
    book(client, d1, s1["id"])
    if (s2["date"], s2["time"]) == (s1["date"], s1["time"]):
        d2, s2 = future_slot(skip=2)
    book(client, d2, s2["id"])
    mine = client.get("/api/appointments", params={"phone": PHONE}).json()
    assert len(mine) == 2
    assert client.get("/api/appointments", params={"phone": OTHER_PHONE}).json() == []


def test_same_caller_time_clash(client):
    docs = client.get("/api/doctors").json()
    # find two doctors with an open slot at the same date/time in the future
    from datetime import timedelta

    from app.clock import today_local

    tomorrow = (today_local() + timedelta(days=1)).isoformat()
    seen = {}
    for d in docs:
        for s in client.get(f"/api/doctors/{d['id']}/availability").json():
            if s["date"] < tomorrow:
                continue
            key = (s["date"], s["time"])
            if key in seen and seen[key][0] != d["id"]:
                first = seen[key]
                assert book(client, first[0], first[1]).status_code == 201
                r = book(client, d["id"], s["id"])
                assert r.status_code == 409 and r.json()["code"] == "caller_time_clash"
                return
            seen.setdefault(key, (d["id"], s["id"]))
    raise AssertionError("no overlapping slots found")


def test_persistence_across_restart(client, future_slot, db_url):
    doc_id, slot = future_slot()
    apt = book(client, doc_id, slot["id"]).json()
    # Simulate a restart: new engine on the same file, re-run idempotent seeding.
    database.configure_engine(db_url)
    database.init_db()
    with database.SessionLocal() as s:
        run_seed(s)
    stored = {a["id"]: a for a in client.get("/api/appointments").json()}
    assert stored[apt["id"]]["status"] == "confirmed"
    assert slot["id"] not in {s["id"] for s in client.get(f"/api/doctors/{doc_id}/availability").json()}


def test_calls_endpoint_empty_and_404(client):
    assert client.get("/api/calls").json() == []
    assert client.get("/api/calls/call_missing").status_code == 404


def test_voice_ws_rejects_without_keys(client):
    from starlette.websockets import WebSocketDisconnect

    with client.websocket_connect("/ws") as ws:
        try:
            ws.receive_bytes()
            raise AssertionError("expected close")
        except WebSocketDisconnect as e:
            assert e.code == 1011
            assert "GEMINI_API_KEY" in e.reason
