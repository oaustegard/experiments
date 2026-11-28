def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert frac_calc("1/2", "+", "1/3") == "5/6"
    assert frac_calc("3/4", "-", "3/4") == "0"
    assert frac_calc("-4/6", "*", "3") == "-2"
    assert frac_calc("2", "/", "-6") == "-1/3"
    assert _raises(ValueError, frac_calc, "1/0", "+", "1")


def test_reduces_to_lowest_terms():
    assert frac_calc("10/5", "+", "0") == "2"
    assert frac_calc("2/4", "+", "2/4") == "1"
    assert frac_calc("6/8", "*", "1") == "3/4"


def test_sign_on_numerator_only():
    assert frac_calc("1", "/", "-2") == "-1/2"
    assert frac_calc("-1", "/", "-2") == "1/2"
    assert frac_calc("1/2", "-", "1") == "-1/2"


def test_plus_sign_accepted_not_in_output():
    assert frac_calc("+1/2", "+", "+1/2") == "1"
    assert frac_calc("+3", "*", "1/2") == "3/2"


def test_zero_results():
    assert frac_calc("0", "*", "-5/7") == "0"
    assert frac_calc("-1/2", "+", "1/2") == "0"


def test_all_ops():
    assert frac_calc("1/2", "-", "3/4") == "-1/4"
    assert frac_calc("2/3", "*", "3/4") == "1/2"
    assert frac_calc("1/2", "/", "1/4") == "2"


def test_large_numbers():
    big = 10**40
    assert frac_calc(str(big), "+", "1") == str(big + 1)
    assert frac_calc("1/" + str(big), "*", str(big)) == "1"


def test_division_by_zero():
    assert _raises(ZeroDivisionError, frac_calc, "1/2", "/", "0")
    assert _raises(ZeroDivisionError, frac_calc, "3", "/", "0/5")
    assert _raises(ZeroDivisionError, frac_calc, "3", "/", "-0")


def test_invalid_input_format():
    for bad in ["", " 1", "1 ", "1/ 2", "a", "1.5", "/2", "1/", "--1", "1/2/3", "1/-2"]:
        assert _raises(ValueError, frac_calc, bad, "+", "1"), bad
        assert _raises(ValueError, frac_calc, "1", "+", bad), bad


def test_invalid_op():
    assert _raises(ValueError, frac_calc, "1", "%", "2")
    assert _raises(ValueError, frac_calc, "1", "", "2")
    assert _raises(ValueError, frac_calc, "1", "**", "2")
