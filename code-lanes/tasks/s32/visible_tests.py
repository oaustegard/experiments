def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert convert_base("255", 10, 16) == "ff"
    assert convert_base("-FF", 16, 2) == "-11111111"
    assert convert_base("0010", 2, 10) == "2"
    assert convert_base("z", 36, 10) == "35"
    assert _raises(ValueError, convert_base, "12", 2, 10)


def test_zero_forms():
    assert convert_base("0", 10, 2) == "0"
    assert convert_base("-0", 10, 2) == "0"
    assert convert_base("-000", 16, 8) == "0"


def test_mixed_case_input_lowercase_output():
    assert convert_base("Ff", 16, 10) == "255"
    assert convert_base("255", 10, 36) == "73"
    assert convert_base("35", 10, 36) == "z"
    assert convert_base("ZZ", 36, 16) == "50f"


def test_negative_values():
    assert convert_base("-10", 10, 2) == "-1010"
    assert convert_base("-1010", 2, 10) == "-10"


def test_same_base():
    assert convert_base("00ab", 16, 16) == "ab"


def test_large_numbers():
    n = 3**200
    s = str(n)
    h = convert_base(s, 10, 16)
    assert h == format(n, "x")
    assert convert_base(h, 16, 10) == s


def test_invalid_digits():
    assert _raises(ValueError, convert_base, "8", 8, 10)
    assert _raises(ValueError, convert_base, "g", 16, 10)
    assert _raises(ValueError, convert_base, "-2", 2, 10)


def test_invalid_syntax():
    for bad in ["", "-", " 1", "1 ", "+1", "1.0", "1_0", "--1", "0x1"]:
        assert _raises(ValueError, convert_base, bad, 10, 2), repr(bad)


def test_invalid_bases():
    assert _raises(ValueError, convert_base, "1", 1, 10)
    assert _raises(ValueError, convert_base, "1", 10, 37)
    assert _raises(ValueError, convert_base, "1", 10, 0)
    assert _raises(ValueError, convert_base, "1", True, 10)
    assert _raises(ValueError, convert_base, "1", 10, True)
    assert _raises(ValueError, convert_base, "1", 10.0, 10)
