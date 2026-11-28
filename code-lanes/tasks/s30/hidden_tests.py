def test_basic():
    assert parse_clamped("42", 0, 100) == 42

def test_clamp_high():
    assert parse_clamped("1_000_000", 0, 999) == 999
    assert parse_clamped("101", 0, 100) == 100

def test_clamp_low():
    assert parse_clamped("-7", -5, 5) == -5
    assert parse_clamped("-1", 0, 10) == 0

def test_at_bounds():
    assert parse_clamped("100", 0, 100) == 100
    assert parse_clamped("0", 0, 100) == 0

def test_invalid_returns_none():
    for bad in ("12a", "", "-", "+", "abc", "1.5", "0x10", "1e3", "--1", "+-1", "1 2"):
        assert parse_clamped(bad, 0, 100) is None, bad

def test_whitespace_rejected():
    for bad in (" 5", "5 ", "\n5", "5\t", "- 5"):
        assert parse_clamped(bad, -100, 100) is None, repr(bad)

def test_underscores():
    assert parse_clamped("1_0", 0, 100) == 10
    assert parse_clamped("1_0_0", 0, 1000) == 100
    for bad in ("_1", "1_", "1__0", "_", "+_1", "-_1", "1_-1", "-1_"):
        assert parse_clamped(bad, -1000, 1000) is None, bad

def test_signs():
    assert parse_clamped("+5", 0, 10) == 5
    assert parse_clamped("-5", -10, 10) == -5
    assert parse_clamped("-0", -10, 10) == 0
    assert parse_clamped("+0", -10, 10) == 0

def test_leading_zeros():
    assert parse_clamped("007", 0, 100) == 7
    assert parse_clamped("-00_7", -100, 100) == -7

def test_non_string():
    for bad in (5, None, 5.0, b"5", ["5"]):
        assert parse_clamped(bad, 0, 10) is None

def test_lo_gt_hi():
    for s in ("5", "zzz", 7):
        try:
            parse_clamped(s, 10, 0)
        except ValueError:
            continue
        assert False

def test_lo_eq_hi():
    assert parse_clamped("99", 3, 3) == 3
    assert parse_clamped("-99", 3, 3) == 3

def test_big_values_exact():
    n = 10 ** 30 + 7
    assert parse_clamped(str(n), 0, 10 ** 40) == n
    assert parse_clamped("-" + str(n), -10 ** 40, 0) == -n
    assert parse_clamped(str(n), 0, n - 1) == n - 1

def test_non_ascii_digits():
    assert parse_clamped("٣", 0, 10) is None
    assert parse_clamped("１", 0, 10) is None

def test_returns_int_type():
    r = parse_clamped("5", 0, 10)
    assert type(r) is int

def test_clamped_to_negative_range():
    assert parse_clamped("5", -10, -3) == -3
    assert parse_clamped("-50", -10, -3) == -10
