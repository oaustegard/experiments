def raises(f, *a):
    try:
        f(*a)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert iso_duration_seconds("PT90S") == 90
    assert iso_duration_seconds("P1DT2H3M4S") == 93784
    assert iso_duration_seconds("PT0.5S") == 0.5
    assert raises(iso_duration_seconds, "P1M")


def test_single_components():
    assert iso_duration_seconds("P1D") == 86400
    assert iso_duration_seconds("PT1H") == 3600
    assert iso_duration_seconds("PT1M") == 60
    assert iso_duration_seconds("PT45S") == 45
    assert iso_duration_seconds("P0D") == 0


def test_weeks():
    assert iso_duration_seconds("P2W") == 1209600
    assert iso_duration_seconds("P1W") == 604800
    assert raises(iso_duration_seconds, "P1W2D")
    assert raises(iso_duration_seconds, "P1WT1H")


def test_partial_combinations():
    assert iso_duration_seconds("P3DT4S") == 3 * 86400 + 4
    assert iso_duration_seconds("PT2H30M") == 9000
    assert iso_duration_seconds("P2DT12H") == 2 * 86400 + 43200


def test_return_types():
    r = iso_duration_seconds("PT90S")
    assert isinstance(r, int)
    r = iso_duration_seconds("PT1.5S")
    assert isinstance(r, float) and r == 1.5
    r = iso_duration_seconds("PT1M0.25S")
    assert isinstance(r, float) and r == 60.25


def test_empty_forms_raise():
    for bad in ["P", "PT", "P1DT", "", "T1H"]:
        assert raises(iso_duration_seconds, bad), bad


def test_order_repeat_case_raise():
    for bad in ["PT1S1H", "P1HT1D", "P1D1D", "PT1H1H", "pt1s", "P1d", "PT1s", "P1Y",
                "P1M2D", "PT1.S", "PT.5S", "P1.5D", "P-1D", "PT1H 1M", " PT1S"]:
        assert raises(iso_duration_seconds, bad), bad


def test_non_strings_raise():
    for bad in [None, 5, 1.5, b"PT1S", ["PT1S"]]:
        assert raises(iso_duration_seconds, bad), bad
