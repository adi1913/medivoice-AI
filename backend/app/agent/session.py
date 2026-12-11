"""Per-call conversational state used to enforce the phone-confirmation rule in code."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class CallState:
    call_id: str | None = None
    # A number the caller spoke, validated and read back, awaiting a yes/no.
    pending_phone: str | None = None
    pending_at_user_turn: int = -1
    # The number the caller explicitly confirmed. Only this one may book/cancel.
    confirmed_phone: str | None = None
    # Appointments presented to the caller during a cancel lookup -> user turn when listed.
    listed_for_cancel: dict[str, int] = field(default_factory=dict)
    booked_ids: list[str] = field(default_factory=list)
    cancelled_ids: list[str] = field(default_factory=list)

    def reset_phone(self) -> None:
        self.pending_phone = None
        self.pending_at_user_turn = -1
        self.confirmed_phone = None
        self.listed_for_cancel.clear()
