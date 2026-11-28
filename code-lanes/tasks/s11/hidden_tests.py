def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def _eq(a, b):
    return abs(a - b) < 1e-9


def test_single_number():
    assert _eq(evaluate("42"), 42.0)
    assert isinstance(evaluate("42"), float)
    assert _eq(evaluate("3.25"), 3.25)


def test_precedence():
    assert _eq(evaluate("1 + 2 * 3"), 7.0)
    assert _eq(evaluate("2 * 3 + 1"), 7.0)
    assert _eq(evaluate("10 - 2 * 3"), 4.0)


def test_left_assoc():
    assert _eq(evaluate("10 - 3 - 2"), 5.0)
    assert _eq(evaluate("10 / 4 / 5"), 0.5)
    assert _eq(evaluate("100 / 10 * 2"), 20.0)


def test_parentheses():
    assert _eq(evaluate("(1 + 2) * 3"), 9.0)
    assert _eq(evaluate("((2))"), 2.0)
    assert _eq(evaluate("2 * (3 + 4) * (5 - 1)"), 56.0)


def test_unary_minus():
    assert _eq(evaluate("-3"), -3.0)
    assert _eq(evaluate("(1 + 2) * -3"), -9.0)
    assert _eq(evaluate("2 - -3"), 5.0)
    assert _eq(evaluate("--3"), 3.0)
    assert _eq(evaluate("-(2 + 3)"), -5.0)
    assert _eq(evaluate("3 * -2 * -2"), 12.0)


def test_unary_plus():
    assert _eq(evaluate("+5"), 5.0)
    assert _eq(evaluate("2 + +3"), 5.0)
    assert _eq(evaluate("-+-1"), 1.0)


def test_whitespace():
    assert _eq(evaluate("  1+2  "), 3.0)
    assert _eq(evaluate("1\t+\n2"), 3.0)
    assert _eq(evaluate("( 1 + 2 )*3"), 9.0)


def test_decimals():
    assert _eq(evaluate("0.1 + 0.2"), 0.3)
    assert _eq(evaluate("1.5 * 4"), 6.0)
    assert _eq(evaluate("007"), 7.0)


def test_true_division():
    assert _eq(evaluate("7 / 2"), 3.5)
    assert _eq(evaluate("1 / 3 * 3"), 1.0)


def test_division_by_zero():
    assert _raises(ZeroDivisionError, evaluate, "1 / 0")
    assert _raises(ZeroDivisionError, evaluate, "1 / (2 - 2)")
    assert _raises(ZeroDivisionError, evaluate, "5 / 0.0")


def test_empty():
    assert _raises(ValueError, evaluate, "")
    assert _raises(ValueError, evaluate, "   ")


def test_unknown_chars():
    assert _raises(ValueError, evaluate, "2 ^ 3")
    assert _raises(ValueError, evaluate, "a + 1")
    assert _raises(ValueError, evaluate, "1 % 2")
    assert _raises(ValueError, evaluate, "1,5")


def test_unbalanced():
    assert _raises(ValueError, evaluate, "2 * (3")
    assert _raises(ValueError, evaluate, "2 * 3)")
    assert _raises(ValueError, evaluate, "((1)")
    assert _raises(ValueError, evaluate, ")(")


def test_empty_parens():
    assert _raises(ValueError, evaluate, "()")
    assert _raises(ValueError, evaluate, "1 + ()")


def test_missing_operand():
    assert _raises(ValueError, evaluate, "2 +")
    assert _raises(ValueError, evaluate, "* 3")
    assert _raises(ValueError, evaluate, "2 * / 3")
    assert _raises(ValueError, evaluate, "-")
    assert _raises(ValueError, evaluate, "(2 +)")


def test_adjacent_atoms():
    assert _raises(ValueError, evaluate, "2 3")
    assert _raises(ValueError, evaluate, "(1)(2)")
    assert _raises(ValueError, evaluate, "2(3)")
    assert _raises(ValueError, evaluate, "(1) 2")


def test_bad_numbers():
    assert _raises(ValueError, evaluate, ".5")
    assert _raises(ValueError, evaluate, "5.")
    assert _raises(ValueError, evaluate, "1..2")
    assert _raises(ValueError, evaluate, "1.2.3")


def test_non_string():
    assert _raises(ValueError, evaluate, None)
    assert _raises(ValueError, evaluate, 5)


def test_deep_nesting_ok():
    assert _eq(evaluate("(" * 50 + "1" + ")" * 50), 1.0)


def test_long_chain():
    assert _eq(evaluate(" + ".join(["1"] * 500)), 500.0)
