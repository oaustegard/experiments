def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_ties_to_even_n0():
    assert round_half_even("0.5", 0) == "0"
    assert round_half_even("1.5", 0) == "2"
    assert round_half_even("2.5", 0) == "2"
    assert round_half_even("3.5", 0) == "4"

def test_negative_ties():
    assert round_half_even("-2.5", 0) == "-2"
    assert round_half_even("-3.5", 0) == "-4"
    assert round_half_even("-1.005", 2) == "-1.00"
    assert round_half_even("-1.015", 2) == "-1.02"

def test_above_and_below_tie():
    assert round_half_even("0.1251", 2) == "0.13"
    assert round_half_even("0.1249", 2) == "0.12"
    assert round_half_even("2.5000001", 0) == "3"
    assert round_half_even("2.4999999", 0) == "2"

def test_pad():
    assert round_half_even("7", 2) == "7.00"
    assert round_half_even("7.1", 3) == "7.100"

def test_exact_no_change():
    assert round_half_even("3.14", 2) == "3.14"
    assert round_half_even("3.14", 5) == "3.14000"

def test_no_point_when_n0():
    assert round_half_even("12.3", 0) == "12"
    assert "." not in round_half_even("99.9", 0)

def test_carry_propagates():
    assert round_half_even("9.995", 2) == "10.00"
    assert round_half_even("99.9", 0) == "100"
    assert round_half_even("0.999", 2) == "1.00"
    assert round_half_even("-9.96", 1) == "-10.0"

def test_negative_zero_collapses():
    assert round_half_even("-0.001", 2) == "0.00"
    assert round_half_even("-0.4", 0) == "0"
    assert round_half_even("-0", 0) == "0"
    assert round_half_even("-0.0", 1) == "0.0"
    assert round_half_even("-0.5", 0) == "0"

def test_plus_sign_dropped():
    assert round_half_even("+4.567", 1) == "4.6"
    assert round_half_even("+0", 1) == "0.0"

def test_leading_zeros_stripped():
    assert round_half_even("007.5", 0) == "8"
    assert round_half_even("000.125", 2) == "0.12"
    assert round_half_even("0000", 2) == "0.00"

def test_leading_zero_kept_for_fraction():
    assert round_half_even("0.049", 2) == "0.05"
    assert round_half_even("0.004", 2) == "0.00"
    assert round_half_even("0.005", 2) == "0.00"
    assert round_half_even("0.015", 2) == "0.02"

def test_tie_even_digits_n_places():
    assert round_half_even("1.25", 1) == "1.2"
    assert round_half_even("1.35", 1) == "1.4"
    assert round_half_even("0.125", 2) == "0.12"
    assert round_half_even("0.375", 2) == "0.38"

def test_not_tie_with_trailing_digits():
    assert round_half_even("1.250", 1) == "1.2"
    assert round_half_even("1.2501", 1) == "1.3"

def test_huge_precision():
    s = "1." + "0" * 40 + "5"
    assert round_half_even(s, 40) == "1." + "0" * 40
    s2 = "1." + "0" * 39 + "15"
    assert round_half_even(s2, 40) == "1." + "0" * 38 + "02"

def test_big_integer():
    assert round_half_even("123456789012345678901234567890.5", 0) == "123456789012345678901234567890"

def test_invalid_strings():
    for bad in ("", " 1", "1 ", ".5", "5.", "1e3", "--1", "+-1", "1.2.3", "abc", "1,5", "-", "+", "1_0", "٣"):
        assert _raises(lambda: round_half_even(bad, 1)), bad

def test_invalid_n():
    for bad in (-1, 1.0, "2", None, True):
        assert _raises(lambda: round_half_even("1.5", bad)), bad
