"""Clinic-local time helpers (all schedule dates/times are in the clinic's timezone)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.config import get_settings


def clinic_tz() -> ZoneInfo:
    return ZoneInfo(get_settings().clinic_timezone)


def now_local() -> datetime:
    return datetime.now(clinic_tz())


def today_local() -> date:
    return now_local().date()


def slot_instant(day: str, hhmm: str) -> datetime:
    """Clinic-local YYYY-MM-DD + HH:MM → aware UTC datetime."""
    local = datetime.strptime(f"{day} {hhmm}", "%Y-%m-%d %H:%M").replace(tzinfo=clinic_tz())
    return local.astimezone(timezone.utc)


def as_utc(dt: datetime) -> datetime:
    """SQLite returns naive datetimes; treat them as UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def is_past(day: str, hhmm: str) -> bool:
    return slot_instant(day, hhmm) <= datetime.now(timezone.utc)


WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
WEEKDAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def weekday_short(d: date) -> str:
    return WEEKDAYS[d.weekday()]


def parse_requested_date(value: str | None) -> date | None:
    """Accept YYYY-MM-DD (what the LLM is instructed to send) plus a few relative words as a fallback."""
    if not value:
        return None
    v = value.strip().lower()
    today = today_local()
    if v in {"today", "now"}:
        return today
    if v == "tomorrow":
        return today + timedelta(days=1)
    if v in {"day after tomorrow", "overmorrow"}:
        return today + timedelta(days=2)
    for i, name in enumerate(WEEKDAY_NAMES):
        if name in v:
            return today + timedelta(days=(i - today.weekday()) % 7)
    try:
        return date.fromisoformat(v[:10])
    except ValueError:
        return None
