def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_seconds_only():
    assert iso_duration_seconds("PT90S") == 90
    assert iso_duration_seconds("PT0S") == 0


def test_minutes_hours():
    assert iso_duration_seconds("PT5M") == 300
    assert iso_duration_seconds("PT2H") == 7200
    assert iso_duration_seconds("PT1H30M") == 5400


def test_days():
    assert iso_duration_seconds("P1D") == 86400
    assert iso_duration_seconds("P0D") == 0


def test_full():
    assert iso_duration_seconds("P1DT2H3M4S") == 93784
    assert iso_duration_seconds("P10DT10H10M10S") == 10 * 86400 + 36000 + 600 + 10


def test_weeks():
    assert iso_duration_seconds("P2W") == 1209600
    assert iso_duration_seconds("P0W") == 0


def test_fraction():
    assert iso_duration_seconds("PT0.5S") == 0.5
    assert iso_duration_seconds("PT1M1.25S") == 61.25
    assert isinstance(iso_duration_seconds("PT0.5S"), float)


def test_int_type_when_whole():
    assert isinstance(iso_duration_seconds("PT90S"), int)
    assert isinstance(iso_duration_seconds("P1D"), int)


def test_large_values_not_normalised():
    assert iso_duration_seconds("PT100M") == 6000
    assert iso_duration_seconds("PT99999S") == 99999
    assert iso_duration_seconds("P400D") == 400 * 86400


def test_day_and_seconds_skipping_middle():
    assert iso_duration_seconds("P1DT5S") == 86405
    assert iso_duration_seconds("PT1H5S") == 3605


def test_months_years_rejected():
    assert _raises(ValueError, iso_duration_seconds, "P1M")
    assert _raises(ValueError, iso_duration_seconds, "P1Y")
    assert _raises(ValueError, iso_duration_seconds, "P1Y2M3DT4H")


def test_bare_p_and_t():
    assert _raises(ValueError, iso_duration_seconds, "P")
    assert _raises(ValueError, iso_duration_seconds, "PT")
    assert _raises(ValueError, iso_duration_seconds, "P1DT")


def test_out_of_order_and_repeated():
    assert _raises(ValueError, iso_duration_seconds, "PT1S1M")
    assert _raises(ValueError, iso_duration_seconds, "PT1M1M")
    assert _raises(ValueError, iso_duration_seconds, "PT1H1H")
    assert _raises(ValueError, iso_duration_seconds, "PT1S1S")


def test_week_combined_rejected():
    assert _raises(ValueError, iso_duration_seconds, "P1W2D")
    assert _raises(ValueError, iso_duration_seconds, "P1WT1H")


def test_missing_t():
    assert _raises(ValueError, iso_duration_seconds, "P1H")
    assert _raises(ValueError, iso_duration_seconds, "P1D2H")
    assert _raises(ValueError, iso_duration_seconds, "P5S")


def test_case_whitespace_empty():
    assert _raises(ValueError, iso_duration_seconds, "pt5s")
    assert _raises(ValueError, iso_duration_seconds, " PT5S")
    assert _raises(ValueError, iso_duration_seconds, "PT5S ")
    assert _raises(ValueError, iso_duration_seconds, "")
    assert _raises(ValueError, iso_duration_seconds, "PT 5S")


def test_bad_numbers():
    assert _raises(ValueError, iso_duration_seconds, "PT-5S")
    assert _raises(ValueError, iso_duration_seconds, "PT1.S")
    assert _raises(ValueError, iso_duration_seconds, "PT.5S")
    assert _raises(ValueError, iso_duration_seconds, "PT1.5M")
    assert _raises(ValueError, iso_duration_seconds, "P1.5D")
    assert _raises(ValueError, iso_duration_seconds, "PT5")


def test_non_string():
    assert _raises(ValueError, iso_duration_seconds, None)
    assert _raises(ValueError, iso_duration_seconds, 90)
