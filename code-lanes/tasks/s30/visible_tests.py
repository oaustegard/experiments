def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert parse_clamped("42", 0, 100) == 42
    assert parse_clamped("1_000_000", 0, 999) == 999
    assert parse_clamped("-7", -5, 5) == -5
    assert parse_clamped("12a", 0, 100) is None
    assert parse_clamped("_1", 0, 100) is None


def test_clamp_low_and_high():
    assert parse_clamped("-100", 0, 10) == 0
    assert parse_clamped("100", 0, 10) == 10
    assert parse_clamped("5", 5, 5) == 5


def test_sign_and_leading_zeros():
    assert parse_clamped("+15", 0, 100) == 15
    assert parse_clamped("007", 0, 100) == 7
    assert parse_clamped("-0", -5, 5) == 0
    assert parse_clamped("-0", 1, 5) == 1


def test_underscores():
    assert parse_clamped("1_0", 0, 100) == 10
    for bad in ["1_", "1__0", "_", "1_000_", "-_1", "+_5"]:
        assert parse_clamped(bad, 0, 100) is None, bad


def test_bad_formats():
    for bad in ["", " 1", "1 ", "+", "-", "1.5", "0x10", "1e3", "--1", "+-1", "\n5"]:
        assert parse_clamped(bad, 0, 100) is None, bad


def test_non_string_returns_none():
    assert parse_clamped(5, 0, 10) is None
    assert parse_clamped(None, 0, 10) is None
    assert parse_clamped(1.5, 0, 10) is None


def test_big_values_exact():
    big = 10**30 + 7
    assert parse_clamped(str(big), 0, 10**40) == big
    assert parse_clamped("-" + str(big), -10**40, 0) == -big


def test_lo_greater_than_hi_checked_first():
    assert _raises(ValueError, parse_clamped, "5", 10, 0)
    assert _raises(ValueError, parse_clamped, "bad", 10, 0)
    assert _raises(ValueError, parse_clamped, None, 1, 0)
