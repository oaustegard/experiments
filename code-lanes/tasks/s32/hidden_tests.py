def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_dec_to_hex():
    assert convert_base("255", 10, 16) == "ff"

def test_neg_hex_to_bin():
    assert convert_base("-FF", 16, 2) == "-11111111"

def test_leading_zeros_removed():
    assert convert_base("0010", 2, 10) == "2"
    assert convert_base("000", 10, 2) == "0"

def test_z_36():
    assert convert_base("z", 36, 10) == "35"
    assert convert_base("Z", 36, 10) == "35"
    assert convert_base("35", 10, 36) == "z"

def test_invalid_digit_for_base():
    assert _raises(lambda: convert_base("12", 2, 10))
    assert _raises(lambda: convert_base("g", 16, 10))
    assert _raises(lambda: convert_base("8", 8, 10))

def test_negative_zero():
    assert convert_base("-0", 10, 2) == "0"
    assert convert_base("-000", 16, 10) == "0"

def test_empty_and_sign_only():
    assert _raises(lambda: convert_base("", 10, 2))
    assert _raises(lambda: convert_base("-", 10, 2))

def test_bad_characters():
    for bad in (" 1", "1 ", "+1", "1.0", "--1", "1-", "0x1f", "1_0", "٣", "é"):
        assert _raises(lambda: convert_base(bad, 16, 10)), bad

def test_bad_bases():
    for b in (1, 0, 37, -2, 10.0, "10", None, True):
        assert _raises(lambda: convert_base("1", b, 10)), b
        assert _raises(lambda: convert_base("1", 10, b)), b

def test_bad_base_checked_even_if_input_bad():
    assert _raises(lambda: convert_base("zzz", 40, 10))

def test_same_base_normalizes():
    assert convert_base("ABC", 16, 16) == "abc"
    assert convert_base("0077", 8, 8) == "77"

def test_base2_to_base36():
    assert convert_base("11111111", 2, 36) == "73"

def test_binary_negative_to_decimal():
    assert convert_base("-1010", 2, 10) == "-10"

def test_mixed_case_input():
    assert convert_base("aBcD", 16, 10) == "43981"

def test_roundtrip_many():
    for n in (1, 7, 35, 36, 1295, 123456789, 2 ** 64 + 3):
        for b in (2, 3, 8, 16, 36):
            s = convert_base(str(n), 10, b)
            assert convert_base(s, b, 10) == str(n)
            assert convert_base("-" + str(n), 10, b) == "-" + s

def test_huge():
    n = 7 ** 500
    s = convert_base(str(n), 10, 7)
    assert s == "1" + "0" * 500
    assert convert_base(s, 7, 10) == str(n)

def test_to_base_36_lowercase():
    out = convert_base("ffffffff", 16, 36)
    assert out == out.lower() and out == "1z141z3"

def test_single_digit_values():
    assert convert_base("1", 2, 2) == "1"
    assert convert_base("9", 10, 9) == "10"
