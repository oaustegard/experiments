def test_ordinary_1():
    assert count_weekdays("2024-01-01", "2024-01-07") == 5

def test_ordinary_2():
    assert count_weekdays("2024-01-01", "2024-01-14") == 10

def test_ordinary_3():
    assert count_weekdays("2024-01-06", "2024-01-07") == 0

def test_ordinary_4():
    assert count_weekdays("2024-02-01", "2024-03-03") == 22

def test_ordinary_5():
    assert count_weekdays("2023-12-29", "2024-01-07") == 6

def test_ordinary_6():
    assert count_weekdays("2024-01-06", "2024-01-14") == 5

def test_ordinary_7():
    assert count_weekdays("2024-01-01", "2024-12-29") == 260

def test_ordinary_8():
    assert count_weekdays("2024-02-24", "2024-03-03") == 5

def test_ordinary_9():
    assert count_weekdays("2024-01-01", "2024-01-28") == 20

def test_ordinary_10():
    assert count_weekdays("2024-01-07", "2024-01-07") == 0

def test_ordinary_11():
    assert count_weekdays("2024-01-06", "2024-01-06") == 0

def test_ordinary_12():
    assert count_weekdays("2023-01-01", "2023-12-31") == 260

def test_ordinary_13():
    assert count_weekdays("2020-02-29", "2020-03-01") == 0

def test_ordinary_14():
    assert count_weekdays("2024-01-13", "2024-01-21") == 5

def test_ordinary_15():
    assert count_weekdays("2000-01-01", "2000-01-02") == 0

def test_rule_1():
    assert count_weekdays("2024-01-03", "2024-01-03") == 1

def test_rule_2():
    assert count_weekdays("2024-01-01", "2024-01-05") == 5

def test_rule_3():
    assert count_weekdays("2024-01-05", "2024-01-08") == 2

def test_rule_4():
    assert count_weekdays("2024-01-08", "2024-01-12") == 5

def test_rule_5():
    assert count_weekdays("2024-02-28", "2024-03-01") == 3
