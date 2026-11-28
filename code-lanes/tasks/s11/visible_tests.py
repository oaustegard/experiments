def raises(exc, s):
    try:
        evaluate(s)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_spec_examples():
    assert evaluate("1 + 2 * 3") == 7.0
    assert evaluate("(1 + 2) * -3") == -9.0
    assert evaluate("10 / 4 / 5") == 0.5
    assert raises(ValueError, "2 * (3")
    assert raises(ZeroDivisionError, "1 / (2 - 2)")


def test_returns_float():
    r = evaluate("3")
    assert isinstance(r, float) and r == 3.0
    assert isinstance(evaluate("4 / 2"), float)
    assert evaluate("2.5") == 2.5
    assert evaluate("0") == 0.0


def test_precedence_and_associativity():
    assert evaluate("2 + 3 * 4 - 5") == 9.0
    assert evaluate("10 - 4 - 3") == 3.0
    assert evaluate("100 / 10 / 5") == 2.0
    assert evaluate("8 / 4 * 2") == 4.0
    assert evaluate("2 * 3 + 4 * 5") == 26.0


def test_parentheses():
    assert evaluate("((2))") == 2.0
    assert evaluate("2 * (3 + 4)") == 14.0
    assert evaluate("(1 + 2) * (3 + 4)") == 21.0
    assert evaluate("10 - (4 - 3)") == 9.0


def test_unary_operators():
    assert evaluate("--3") == 3.0
    assert evaluate("2 - -3") == 5.0
    assert evaluate("-2 * 3") == -6.0
    assert evaluate("+4") == 4.0
    assert evaluate("-(1 + 2)") == -3.0
    assert evaluate("2 * -+-3") == 6.0


def test_whitespace_ignored():
    assert evaluate("  1+2 ") == 3.0
    assert evaluate("1 +\t2 *\n3") == 7.0
    assert evaluate("1.5*2") == 3.0


def test_zero_division():
    assert raises(ZeroDivisionError, "1/0")
    assert raises(ZeroDivisionError, "5 / (3 - 3) + 1")
    assert evaluate("0 / 5") == 0.0


def test_malformed_raises_value_error():
    for bad in ["", "   ", "2+", "*3", "2 3", "(1)(2)", "()", "(", ")", "1 +* 2", "2 $ 3",
                "a", ".5", "5.", "1..2", "(1 + 2", "1 + 2)", "1 2 + 3", "2 ** 3", "+", "-"]:
        assert raises(ValueError, bad), bad


def test_non_string_raises_value_error():
    for bad in [None, 5, 1.5, ["1"], b"1"]:
        assert raises(ValueError, bad), bad
