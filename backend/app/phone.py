"""Phone-number parsing for numbers spoken during the call.

Callers are identified ONLY by the number they say. Speech-to-text may return
digits ("98480 21345") or words ("nine eight four double eight ..."), so we
normalise both forms to +91XXXXXXXXXX (Indian mobile numbers).
"""

from __future__ import annotations

import re

from app.errors import ValidationError

_WORD_DIGITS = {
    "zero": "0", "oh": "0", "o": "0", "nought": "0",
    "one": "1", "two": "2", "to": "2", "too": "2", "three": "3", "four": "4", "for": "4",
    "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9",
}
_MULTIPLIERS = {"double": 2, "triple": 3}


def spoken_to_digits(text: str) -> str:
    """Convert a spoken/transcribed number into a digit string."""
    tokens = re.findall(r"[a-zA-Z]+|\d+", text.lower())
    out: list[str] = []
    repeat = 1
    for tok in tokens:
        if tok in _MULTIPLIERS:
            repeat = _MULTIPLIERS[tok]
            continue
        if tok.isdigit():
            digits = tok
        elif tok in _WORD_DIGITS:
            digits = _WORD_DIGITS[tok]
        else:
            continue  # filler words: "my", "number", "is", "plus"...
        # "double 8" repeats the next single digit; with a multi-digit group, repeat its first digit
        out.append(digits[0] * repeat + digits[1:])
        repeat = 1
    return "".join(out)


def normalize_phone(raw: str) -> str:
    """Return +91XXXXXXXXXX or raise ValidationError with a caller-friendly message."""
    digits = spoken_to_digits(raw)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10:
        raise ValidationError(
            f"That number has {len(digits)} digits. Please provide a 10-digit mobile number.", code="invalid_phone"
        )
    if digits[0] not in "6789":
        raise ValidationError("Indian mobile numbers start with 6, 7, 8 or 9. Please check the number.", code="invalid_phone")
    return f"+91{digits}"


def display_phone(normalized: str) -> str:
    d = normalized.removeprefix("+91")
    return f"+91 {d[:5]} {d[5:]}"


def spoken_readback(normalized: str) -> str:
    """Digit-by-digit readback, grouped for clarity: '9 8 4 8 0 - 2 1 3 4 5'."""
    d = normalized.removeprefix("+91")
    return f"{' '.join(d[:5])} - {' '.join(d[5:])}"


def last4(normalized: str) -> str:
    return normalized[-4:]
