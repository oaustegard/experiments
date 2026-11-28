def test_example_1():
    assert format_duration(3661) == "1h 1m 1s"

def test_example_2():
    assert format_duration(7384) == "2h 3m 4s"

def test_example_3():
    assert format_duration(90061) == "25h 1m 1s"

def test_max_minutes_seconds():
    assert format_duration(3599 + 3600) == "1h 59m 59s"

def test_large_hours():
    assert format_duration(360000 + 61) == "100h 1m 1s"

def test_single_digit_values():
    assert format_duration(3600 + 120 + 5) == "1h 2m 5s"
