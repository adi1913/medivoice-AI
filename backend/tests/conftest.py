"""Test setup: isolated SQLite file per test, no real API keys."""

from __future__ import annotations

import os

# Must be set before app modules read settings.
os.environ["GEMINI_API_KEY"] = ""
os.environ["GOOGLE_API_KEY"] = ""
os.environ["ELEVENLABS_API_KEY"] = ""
os.environ["SEED_SAMPLE_APPOINTMENTS"] = "false"
os.environ["DATABASE_URL"] = "sqlite:///./app/data/_pytest_bootstrap.db"

from collections.abc import Iterator  # noqa: E402
from datetime import timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import database  # noqa: E402
from app.clock import today_local  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.seed import run_seed  # noqa: E402


@pytest.fixture()
def db_url(tmp_path) -> str:
    return f"sqlite:///{(tmp_path / 'test.db').as_posix()}"


@pytest.fixture()
def db(db_url) -> Iterator:
    get_settings.cache_clear()
    database.configure_engine(db_url)
    database.init_db()
    with database.SessionLocal() as s:
        run_seed(s)
    with database.SessionLocal() as s:
        yield s


@pytest.fixture()
def client(db) -> Iterator[TestClient]:
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture()
def future_slot(client):
    """Return (doctor_id, slot) for the first available slot from tomorrow onward."""

    def pick(doctor_id: str | None = None, skip: int = 0):
        doctors = client.get("/api/doctors").json()
        tomorrow = (today_local() + timedelta(days=1)).isoformat()
        for d in doctors:
            if doctor_id and d["id"] != doctor_id:
                continue
            slots = [s for s in client.get(f"/api/doctors/{d['id']}/availability").json() if s["date"] >= tomorrow]
            if len(slots) > skip:
                return d["id"], slots[skip]
        raise AssertionError("no future slot")

    return pick


PHONE = "9848021345"
OTHER_PHONE = "9963277810"
