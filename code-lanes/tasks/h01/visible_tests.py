def test_example_fraction_pad():
    assert format_money("1234.5") == "$1,234.50"

def test_example_round_down():
    assert format_money("7.891") == "$7.89"

def test_example_million():
    assert format_money("1000000") == "$1,000,000.00"

def test_zero():
    assert format_money("0") == "$0.00"

def test_small_integer():
    assert format_money("5") == "$5.00"

def test_round_up():
    assert format_money("3.999") == "$4.00"

def test_three_digits_no_comma():
    assert format_money("999.99") == "$999.99"

def test_commas_every_three():
    assert format_money("12345678.9") == "$12,345,678.90"

def test_many_digits_exact():
    assert format_money("12345678901234567890.123") == "$12,345,678,901,234,567,890.12"
