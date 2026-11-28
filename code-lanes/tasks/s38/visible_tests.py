def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert days_between("2024-01-01", "2024-01-31") == 30
    assert days_between("2024-03-01", "2024-02-01") == -29
    assert days_between("1999-12-31", "2000-03-01") == 61
    assert _raises(ValueError, days_between, "2023-02-29", "2023-03-01")


def test_same_date_zero():
    assert days_between("2020-05-05", "2020-05-05") == 0


def test_sign():
    assert days_between("2020-01-01", "2020-01-02") == 1
    assert days_between("2020-01-02", "2020-01-01") == -1


def test_full_years():
    assert days_between("2023-01-01", "2024-01-01") == 365
    assert days_between("2024-01-01", "2025-01-01") == 366
    assert days_between("1900-01-01", "1901-01-01") == 365
    assert days_between("2000-01-01", "2001-01-01") == 366


def test_century_leap_rules():
    assert days_between("1900-02-28", "1900-03-01") == 1
    assert days_between("2000-02-28", "2000-03-01") == 2
    assert days_between("2100-02-28", "2100-03-01") == 1


def test_long_span():
    assert days_between("0001-01-01", "0401-01-01") == 400 * 365 + 97
    assert days_between("0001-01-01", "9999-12-31") == 3652058


def test_nonexistent_dates():
    for bad in ["2024-13-01", "2024-02-30", "2024-04-31", "2024-00-10", "2024-01-00", "0000-01-01", "1900-02-29"]:
        assert _raises(ValueError, days_between, bad, "2024-01-01"), bad
        assert _raises(ValueError, days_between, "2024-01-01", bad), bad


def test_bad_format_and_types():
    for bad in ["2024-1-01", "2024/01/01", " 2024-01-01", "2024-01-01 ", "24-01-01", "20240101", "", "2024-01-011", "abcd-ef-gh"]:
        assert _raises(ValueError, days_between, bad, "2024-01-01"), repr(bad)
    assert _raises(ValueError, days_between, "2024-01-01", None)
    assert _raises(ValueError, days_between, 20240101, "2024-01-01")
