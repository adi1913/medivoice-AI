import pytest

from app.errors import ValidationError
from app.phone import display_phone, normalize_phone, spoken_readback, spoken_to_digits


@pytest.mark.parametrize(
    "raw",
    ["9848021345", "98480 21345", "+91 98480-21345", "09848021345", "919848021345",
     "nine eight four eight zero two one three four five", "98480 double one 345".replace("double one", "2 1"),
     "nine eight four eight oh two one three four five"],
)
def test_normalize_valid(raw):
    assert normalize_phone(raw) == "+919848021345"


def test_spoken_double_triple():
    assert spoken_to_digits("nine double eight triple seven") == "988777"


@pytest.mark.parametrize("raw", ["12345", "984802134", "98480213456", "5848021345", "", "hello"])
def test_normalize_invalid(raw):
    with pytest.raises(ValidationError) as e:
        normalize_phone(raw)
    assert e.value.code == "invalid_phone"


def test_readback_and_display():
    p = normalize_phone("9848021345")
    assert spoken_readback(p) == "9 8 4 8 0 - 2 1 3 4 5"
    assert display_phone(p) == "+91 98480 21345"
