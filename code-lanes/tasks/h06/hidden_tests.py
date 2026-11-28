def test_ordinary_1():
    assert format_duration(3661) == "1h 1m 1s"

def test_ordinary_2():
    assert format_duration(7384) == "2h 3m 4s"

def test_ordinary_3():
    assert format_duration(90061) == "25h 1m 1s"

def test_ordinary_4():
    assert format_duration(3725) == "1h 2m 5s"

def test_ordinary_5():
    assert format_duration(86399) == "23h 59m 59s"

def test_ordinary_6():
    assert format_duration(360061) == "100h 1m 1s"

def test_ordinary_7():
    assert format_duration(37261) == "10h 21m 1s"

def test_ordinary_8():
    assert format_duration(3723) == "1h 2m 3s"

def test_ordinary_9():
    assert format_duration(43932) == "12h 12m 12s"

def test_ordinary_10():
    assert format_duration(11111) == "3h 5m 11s"

def test_ordinary_11():
    assert format_duration(5999) == "1h 39m 59s"

def test_ordinary_12():
    assert format_duration(86461) == "24h 1m 1s"

def test_ordinary_13():
    assert format_duration(4271) == "1h 11m 11s"

def test_ordinary_14():
    assert format_duration(99999) == "27h 46m 39s"

def test_ordinary_15():
    assert format_duration(7261) == "2h 1m 1s"

def test_rule_1():
    assert format_duration(0) == "0s"

def test_rule_2():
    assert format_duration(45) == "45s"

def test_rule_3():
    assert format_duration(3600) == "1h"

def test_rule_4():
    assert format_duration(3605) == "1h 5s"

def test_rule_5():
    assert format_duration(60) == "1m"

def test_rule_6():
    assert format_duration(7200) == "2h"

def test_rule_7():
    assert format_duration(3660) == "1h 1m"

def test_rule_8():
    assert format_duration(59) == "59s"
