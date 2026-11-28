def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_to_small():
    assert to_roman(1) == "I"
    assert to_roman(2) == "II"
    assert to_roman(3) == "III"
    assert to_roman(4) == "IV"
    assert to_roman(5) == "V"
    assert to_roman(9) == "IX"


def test_to_tens_hundreds():
    assert to_roman(14) == "XIV"
    assert to_roman(40) == "XL"
    assert to_roman(49) == "XLIX"
    assert to_roman(90) == "XC"
    assert to_roman(400) == "CD"
    assert to_roman(900) == "CM"
    assert to_roman(444) == "CDXLIV"


def test_to_big():
    assert to_roman(1994) == "MCMXCIV"
    assert to_roman(2024) == "MMXXIV"
    assert to_roman(3888) == "MMMDCCCLXXXVIII"
    assert to_roman(3999) == "MMMCMXCIX"
    assert to_roman(3000) == "MMM"


def test_to_out_of_range():
    assert _raises(ValueError, to_roman, 0)
    assert _raises(ValueError, to_roman, -1)
    assert _raises(ValueError, to_roman, 4000)


def test_to_wrong_type():
    assert _raises(ValueError, to_roman, 5.0)
    assert _raises(ValueError, to_roman, "5")
    assert _raises(ValueError, to_roman, True)
    assert _raises(ValueError, to_roman, None)


def test_from_basic():
    assert from_roman("I") == 1
    assert from_roman("IV") == 4
    assert from_roman("XLII") == 42
    assert from_roman("MCMXCIV") == 1994
    assert from_roman("MMXXIV") == 2024
    assert from_roman("MMMCMXCIX") == 3999


def test_roundtrip_all():
    for n in range(1, 4000):
        assert from_roman(to_roman(n)) == n


def test_from_empty():
    assert _raises(ValueError, from_roman, "")


def test_from_lowercase_and_junk():
    assert _raises(ValueError, from_roman, "xiv")
    assert _raises(ValueError, from_roman, "Xiv")
    assert _raises(ValueError, from_roman, "ABC")
    assert _raises(ValueError, from_roman, "X1")


def test_from_whitespace():
    assert _raises(ValueError, from_roman, " X")
    assert _raises(ValueError, from_roman, "X ")
    assert _raises(ValueError, from_roman, "X\n")


def test_from_too_many_repeats():
    assert _raises(ValueError, from_roman, "IIII")
    assert _raises(ValueError, from_roman, "XXXX")
    assert _raises(ValueError, from_roman, "CCCC")
    assert _raises(ValueError, from_roman, "MMMM")


def test_from_repeated_fives():
    assert _raises(ValueError, from_roman, "VV")
    assert _raises(ValueError, from_roman, "LL")
    assert _raises(ValueError, from_roman, "DD")


def test_from_bad_subtractive():
    for bad in ["IC", "IL", "XM", "XD", "VX", "IIX", "VIV", "LC", "DM", "IVI", "IXI", "XCX", "CMC"]:
        assert _raises(ValueError, from_roman, bad), bad


def test_from_noncanonical_order():
    assert _raises(ValueError, from_roman, "IM")
    assert _raises(ValueError, from_roman, "IIV")
    assert _raises(ValueError, from_roman, "XIIX")
    assert _raises(ValueError, from_roman, "VIIII")
    assert _raises(ValueError, from_roman, "IXV")
    assert _raises(ValueError, from_roman, "CCM")


def test_from_wrong_type():
    assert _raises(ValueError, from_roman, 5)
    assert _raises(ValueError, from_roman, None)
    assert _raises(ValueError, from_roman, b"X")


def test_canonical_count():
    seen = set()
    for n in range(1, 4000):
        seen.add(to_roman(n))
    assert len(seen) == 3999


def test_from_subtractive_in_each_place():
    assert from_roman("CMXCIX") == 999
    assert from_roman("CDXCIV") == 494
    assert from_roman("XCIX") == 99
    assert from_roman("XLIV") == 44
