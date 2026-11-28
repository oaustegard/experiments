def raises(f, *a):
    try:
        f(*a)
    except ValueError:
        return True
    return False


def test_to_roman_examples():
    assert to_roman(1994) == "MCMXCIV"
    assert to_roman(49) == "XLIX"
    assert raises(to_roman, 0)


def test_to_roman_values():
    assert to_roman(1) == "I"
    assert to_roman(4) == "IV"
    assert to_roman(9) == "IX"
    assert to_roman(14) == "XIV"
    assert to_roman(400) == "CD"
    assert to_roman(944) == "CMXLIV"
    assert to_roman(2024) == "MMXXIV"
    assert to_roman(3999) == "MMMCMXCIX"


def test_to_roman_invalid():
    for bad in [0, -1, 4000, True, False, 1.0, "5", None]:
        assert raises(to_roman, bad), bad


def test_from_roman_examples():
    assert from_roman("MMXXIV") == 2024
    assert raises(from_roman, "IC")


def test_from_roman_values():
    assert from_roman("I") == 1
    assert from_roman("IV") == 4
    assert from_roman("XLIX") == 49
    assert from_roman("MCMXCIV") == 1994
    assert from_roman("MMMCMXCIX") == 3999
    assert from_roman("MMM") == 3000


def test_from_roman_non_canonical():
    for bad in ["IIII", "VX", "IC", "XM", "IIX", "VV", "MMMM", " X", "X ", "XIIII", "VIV", "IL", "LL"]:
        assert raises(from_roman, bad), bad


def test_from_roman_other_invalid():
    for bad in ["", "xiv", "Xiv", "ABC", "X1", None, 10, b"X"]:
        assert raises(from_roman, bad), bad


def test_roundtrip():
    for n in list(range(1, 200)) + [444, 888, 1666, 1888, 2999, 3444, 3888, 3999]:
        assert from_roman(to_roman(n)) == n
