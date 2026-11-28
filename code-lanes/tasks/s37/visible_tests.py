def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert weekday(2000, 1, 1) == "Sat"
    assert weekday(2024, 2, 29) == "Thu"
    assert weekday(1900, 3, 1) == "Thu"
    assert _raises(ValueError, weekday, 2023, 2, 29)


def test_known_dates():
    assert weekday(1970, 1, 1) == "Thu"
    assert weekday(2023, 12, 25) == "Mon"
    assert weekday(1999, 12, 31) == "Fri"
    assert weekday(2001, 9, 9) == "Sun"


def test_leap_rules():
    assert weekday(2000, 2, 29) == "Tue"
    assert _raises(ValueError, weekday, 1900, 2, 29)
    assert _raises(ValueError, weekday, 2100, 2, 29)
    assert weekday(2096, 2, 29) == "Wed"


def test_consecutive_days_cycle():
    names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    start = names.index(weekday(2024, 2, 26))
    for i, d in enumerate([26, 27, 28, 29]):
        assert weekday(2024, 2, d) == names[(start + i) % 7]
    assert weekday(2024, 3, 1) == names[(start + 4) % 7]


def test_year_one():
    assert weekday(1, 1, 1) == "Mon"


def test_month_lengths():
    assert weekday(2024, 4, 30) == "Tue"
    assert _raises(ValueError, weekday, 2024, 4, 31)
    assert weekday(2024, 12, 31) == "Tue"


def test_out_of_range():
    assert _raises(ValueError, weekday, 2024, 0, 1)
    assert _raises(ValueError, weekday, 2024, 13, 1)
    assert _raises(ValueError, weekday, 2024, 1, 0)
    assert _raises(ValueError, weekday, 2024, 1, 32)
    assert _raises(ValueError, weekday, 0, 1, 1)
    assert _raises(ValueError, weekday, -5, 1, 1)


def test_non_int_and_bool():
    assert _raises(ValueError, weekday, 2024.0, 1, 1)
    assert _raises(ValueError, weekday, "2024", 1, 1)
    assert _raises(ValueError, weekday, 2024, True, 1)
    assert _raises(ValueError, weekday, 2024, 1, True)
    assert _raises(ValueError, weekday, True, 1, 1)
