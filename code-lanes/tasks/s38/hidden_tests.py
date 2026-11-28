def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_examples():
    assert days_between("2024-01-01", "2024-01-31") == 30
    assert days_between("2024-03-01", "2024-02-01") == -29
    assert days_between("1999-12-31", "2000-03-01") == 61

def test_same_date():
    assert days_between("2020-06-15", "2020-06-15") == 0

def test_invalid_dates():
    for bad in ("2023-02-29", "2023-02-30", "2023-13-01", "2023-00-10", "2023-04-31", "0000-01-01", "1900-02-29", "2023-01-00", "2023-01-32"):
        assert _raises(lambda: days_between(bad, "2020-01-01")), bad
        assert _raises(lambda: days_between("2020-01-01", bad)), bad

def test_leap_dates_ok():
    assert days_between("2000-02-28", "2000-03-01") == 2
    assert days_between("2023-02-28", "2023-03-01") == 1
    assert days_between("1900-02-28", "1900-03-01") == 1
    assert days_between("2400-02-28", "2400-03-01") == 2

def test_bad_format():
    for bad in ("2023-1-01", "2023-01-1", "23-01-01", "20230101", "2023/01/01", " 2023-01-01", "2023-01-01 ", "2023-01-01\n",
                "2023-01-011", "12023-01-01", "", "abcd-ef-gh", "2023-01-01T00:00", "٢023-01-01", "+023-01-01"):
        assert _raises(lambda: days_between(bad, "2020-01-01")), repr(bad)

def test_non_string():
    for bad in (None, 20200101, (2020, 1, 1), b"2020-01-01"):
        assert _raises(lambda: days_between(bad, "2020-01-01")), bad
        assert _raises(lambda: days_between("2020-01-01", bad)), bad

def test_one_year():
    assert days_between("2023-01-01", "2024-01-01") == 365
    assert days_between("2024-01-01", "2025-01-01") == 366

def test_century_rules():
    assert days_between("1900-01-01", "1901-01-01") == 365
    assert days_between("2000-01-01", "2001-01-01") == 366
    assert days_between("2100-01-01", "2101-01-01") == 365

def test_400_years():
    assert days_between("2000-01-01", "2400-01-01") == 146097

def test_negative_symmetry():
    assert days_between("2024-12-25", "2024-01-01") == -days_between("2024-01-01", "2024-12-25")
    assert days_between("2024-12-25", "2024-01-01") == -359

def test_extremes():
    assert days_between("0001-01-01", "0001-01-02") == 1
    assert days_between("0001-01-01", "9999-12-31") == 3652058

def test_matches_datetime_sample():
    import datetime
    d = datetime.date(1, 1, 1)
    step = datetime.timedelta(days=997)
    ref = datetime.date(2000, 1, 1)
    while d.year < 9999 - 3:
        assert days_between(d.isoformat(), ref.isoformat()) == (ref - d).days
        assert days_between(ref.isoformat(), d.isoformat()) == (d - ref).days
        d += step

def test_month_lengths():
    expected = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    for m in range(1, 13):
        nxt = f"2023-{m + 1:02d}-01" if m < 12 else "2024-01-01"
        assert days_between(f"2023-{m:02d}-01", nxt) == expected[m - 1]

def test_leap_february_length():
    assert days_between("2024-02-01", "2024-03-01") == 29

def test_returns_int():
    assert type(days_between("2020-01-01", "2020-01-02")) is int
