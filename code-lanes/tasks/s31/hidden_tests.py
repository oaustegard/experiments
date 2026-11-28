def _raises(exc, f):
    try:
        f()
    except exc:
        return True
    return False

def test_add():
    assert frac_calc("1/2", "+", "1/3") == "5/6"

def test_sub_to_zero():
    assert frac_calc("3/4", "-", "3/4") == "0"

def test_mul_whole():
    assert frac_calc("-4/6", "*", "3") == "-2"

def test_div_negative():
    assert frac_calc("2", "/", "-6") == "-1/3"

def test_zero_denominator():
    assert _raises(ValueError, lambda: frac_calc("1/0", "+", "1"))
    assert _raises(ValueError, lambda: frac_calc("1", "+", "5/0"))
    assert _raises(ValueError, lambda: frac_calc("0/0", "*", "1"))

def test_division_by_zero_fraction():
    assert _raises(ZeroDivisionError, lambda: frac_calc("1", "/", "0"))
    assert _raises(ZeroDivisionError, lambda: frac_calc("1/2", "/", "0/5"))
    assert _raises(ZeroDivisionError, lambda: frac_calc("0", "/", "-0"))

def test_zero_divided_by_nonzero():
    assert frac_calc("0", "/", "7/3") == "0"

def test_bad_op():
    for op in ("x", "", "++", "**", "%", None, "//"):
        assert _raises(ValueError, lambda: frac_calc("1", op, "2")), op

def test_bad_format():
    for bad in ("", " 1", "1 ", "1/", "/2", "1/-2", "1.5", "a/b", "--1", "1//2", "1/2/3", "-", "1/ 2", "٣"):
        assert _raises(ValueError, lambda: frac_calc(bad, "+", "1")), bad
        assert _raises(ValueError, lambda: frac_calc("1", "+", bad)), bad

def test_non_string():
    assert _raises(ValueError, lambda: frac_calc(1, "+", "1"))
    assert _raises(ValueError, lambda: frac_calc("1", "+", 0.5))

def test_plus_sign_input():
    assert frac_calc("+1/2", "+", "+1/2") == "1"

def test_unreduced_inputs():
    assert frac_calc("10/5", "+", "0/3") == "2"
    assert frac_calc("6/8", "*", "4/3") == "1"
    assert frac_calc("50/100", "+", "25/100") == "3/4"

def test_negative_result_sign_on_numerator():
    assert frac_calc("1/3", "-", "1/2") == "-1/6"
    assert frac_calc("-1", "/", "3") == "-1/3"
    assert frac_calc("-1/2", "*", "-1/2") == "1/4"
    assert frac_calc("1", "/", "-3") == "-1/3"

def test_zero_has_no_sign():
    assert frac_calc("-0", "*", "5") == "0"
    assert frac_calc("0", "*", "-5/3") == "0"
    assert frac_calc("-1/2", "+", "1/2") == "0"

def test_whole_number_no_denominator():
    assert frac_calc("1/2", "+", "1/2") == "1"
    assert frac_calc("9/3", "*", "1") == "3"
    assert frac_calc("-8/2", "-", "0") == "-4"

def test_leading_zeros():
    assert frac_calc("007/014", "+", "0") == "1/2"

def test_large_numbers():
    big = 10 ** 40
    assert frac_calc(f"{big}/3", "*", "3") == str(big)
    assert frac_calc(f"1/{big}", "+", f"1/{big}") == f"1/{big // 2}"

def test_div_result():
    assert frac_calc("3/4", "/", "9/8") == "2/3"
    assert frac_calc("-3/4", "/", "-9/8") == "2/3"

def test_sub_chain_value():
    assert frac_calc("5", "-", "7/2") == "3/2"
