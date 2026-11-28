def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert round_half_even("2.5", 0) == "2"
    assert round_half_even("3.5", 0) == "4"
    assert round_half_even("-1.005", 2) == "-1.00"
    assert round_half_even("0.1251", 2) == "0.13"
    assert round_half_even("7", 2) == "7.00"


def test_tie_to_odd_digit_rounds_up():
    assert round_half_even("1.015", 2) == "1.02"
    assert round_half_even("-2.5", 0) == "-2"
    assert round_half_even("-3.5", 0) == "-4"


def test_below_tie_rounds_down():
    assert round_half_even("0.1249", 2) == "0.12"
    assert round_half_even("9.4999", 0) == "9"


def test_carry_propagates():
    assert round_half_even("9.99", 1) == "10.0"
    assert round_half_even("99.5", 0) == "100"


def test_zero_padding_and_no_point():
    assert round_half_even("1.5", 4) == "1.5000"
    assert round_half_even("12", 0) == "12"


def test_leading_zeros_removed():
    assert round_half_even("007.5", 1) == "7.5"
    assert round_half_even("000", 0) == "0"
    assert round_half_even("0.4", 0) == "0"


def test_zero_result_has_no_sign():
    assert round_half_even("-0.001", 2) == "0.00"
    assert round_half_even("-0.4", 0) == "0"


def test_plus_sign_dropped():
    assert round_half_even("+3.14159", 2) == "3.14"


def test_invalid_strings():
    for bad in ["", " 1", "1 ", ".5", "5.", "1e3", "abc", "1.2.3", "--1", "+", "-"]:
        assert _raises(ValueError, round_half_even, bad, 1), bad


def test_invalid_n():
    assert _raises(ValueError, round_half_even, "1.5", -1)
    assert _raises(ValueError, round_half_even, "1.5", True)
    assert _raises(ValueError, round_half_even, "1.5", 1.0)
