def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_examples():
    assert weekday(2000, 1, 1) == "Sat"
    assert weekday(2024, 2, 29) == "Thu"
    assert weekday(1900, 3, 1) == "Thu"

def test_feb29_invalid_years():
    assert _raises(lambda: weekday(2023, 2, 29))
    assert _raises(lambda: weekday(1900, 2, 29))
    assert _raises(lambda: weekday(2100, 2, 29))

def test_feb29_valid_years():
    assert weekday(2000, 2, 29) == "Tue"
    assert weekday(2024, 2, 29) == "Thu"
    assert weekday(1600, 2, 29) == "Tue"

def test_known_dates():
    assert weekday(1970, 1, 1) == "Thu"
    assert weekday(1900, 1, 1) == "Mon"
    assert weekday(2001, 9, 11) == "Tue"
    assert weekday(1969, 7, 20) == "Sun"
    assert weekday(2038, 1, 19) == "Tue"
    assert weekday(1, 1, 1) == "Mon"

def test_century_boundary():
    assert weekday(2100, 3, 1) == "Mon"
    assert weekday(2100, 2, 28) == "Sun"
    assert weekday(2000, 3, 1) == "Wed"

def test_range_errors():
    for args in ((0, 1, 1), (-5, 1, 1), (2020, 0, 1), (2020, 13, 1), (2020, 1, 0), (2020, 1, 32),
                 (2020, 4, 31), (2020, 6, 31), (2021, 11, 31), (2020, 2, 30)):
        assert _raises(lambda: weekday(*args)), args

def test_type_errors_as_value_error():
    for args in ((2020.0, 1, 1), ("2020", 1, 1), (2020, 1.5, 1), (2020, 1, None), (True, 1, 1), (2020, True, 1), (2020, 1, True)):
        assert _raises(lambda: weekday(*args)), args

def test_consecutive_days_cycle():
    names = [weekday(2023, 12, d) for d in range(1, 15)]
    seq = ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"]
    assert names == (seq * 2)

def test_across_month_year():
    assert weekday(2023, 12, 31) == "Sun"
    assert weekday(2024, 1, 1) == "Mon"

def test_matches_datetime_sweep():
    import datetime
    names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    d = datetime.date(1, 1, 1)
    one = datetime.timedelta(days=1)
    n = 0
    while d.year < 2500:
        if n % 7 == 0 or d.day in (1, 28, 29, 30, 31):
            assert weekday(d.year, d.month, d.day) == names[d.weekday()], d
        d += one
        n += 1

def test_far_future():
    assert weekday(9999, 12, 31) == "Fri"
    assert weekday(10000, 1, 1) == "Sat"

def test_year_400_cycle():
    for m, d in ((1, 1), (2, 28), (3, 1), (12, 31)):
        assert weekday(1999, m, d) == weekday(2399, m, d)

def test_proleptic_gregorian_around_1582():
    assert weekday(1582, 10, 15) == "Fri"
    assert weekday(1582, 10, 4) == "Mon"

def test_returns_str():
    assert type(weekday(2020, 5, 5)) is str

def test_every_month_first_2021():
    exp = ["Fri", "Mon", "Mon", "Thu", "Sat", "Tue", "Thu", "Sun", "Wed", "Fri", "Mon", "Wed"]
    assert [weekday(2021, m, 1) for m in range(1, 13)] == exp
