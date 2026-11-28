def test_ordinary_1():
    assert format_money("0") == "$0.00"

def test_ordinary_2():
    assert format_money("5") == "$5.00"

def test_ordinary_3():
    assert format_money("1234.5") == "$1,234.50"

def test_ordinary_4():
    assert format_money("7.891") == "$7.89"

def test_ordinary_5():
    assert format_money("1000000") == "$1,000,000.00"

def test_ordinary_6():
    assert format_money("0.004") == "$0.00"

def test_ordinary_7():
    assert format_money("0.999") == "$1.00"

def test_ordinary_8():
    assert format_money("999.994") == "$999.99"

def test_ordinary_9():
    assert format_money("12.3") == "$12.30"

def test_ordinary_10():
    assert format_money("123456789.12") == "$123,456,789.12"

def test_ordinary_11():
    assert format_money("0.10") == "$0.10"

def test_ordinary_12():
    assert format_money("1999.9") == "$1,999.90"

def test_ordinary_13():
    assert format_money("31.416") == "$31.42"

def test_ordinary_14():
    assert format_money("100") == "$100.00"

def test_ordinary_15():
    assert format_money("999.996") == "$1,000.00"

def test_ordinary_16():
    assert format_money("12345678901234567890.123") == "$12,345,678,901,234,567,890.12"

def test_rule_1():
    assert format_money("2.665") == "$2.67"

def test_rule_2():
    assert format_money("0.125") == "$0.13"

def test_rule_3():
    assert format_money("1.005") == "$1.01"

def test_rule_4():
    assert format_money("0.005") == "$0.01"

def test_rule_5():
    assert format_money("999999.995") == "$1,000,000.00"

def test_rule_6():
    assert format_money("10.045") == "$10.05"
