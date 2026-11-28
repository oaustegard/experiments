def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_example():
    b = TokenBucket(2, 1)
    assert [b.allow(0), b.allow(0), b.allow(0)] == [True, True, False]
    assert b.available(0.5) == 0.5
    assert b.allow(1) is True
    assert b.allow(1) is False


def test_cap_at_capacity():
    b = TokenBucket(3, 10)
    assert b.available(100) == 3
    assert b.allow(100, 3) is True
    assert b.allow(100) is False


def test_cost_parameter():
    b = TokenBucket(4, 1)
    assert b.allow(0, 3) is True
    assert b.allow(0, 2) is False
    assert b.available(0) == 1
    assert b.allow(1, 2) is True


def test_failed_allow_removes_nothing_and_keeps_accrual():
    b = TokenBucket(2, 1)
    b.allow(0)
    b.allow(0)
    assert b.allow(0.5) is False
    assert b.available(0.5) == 0.5
    assert b.allow(1) is True


def test_cost_above_capacity_always_false():
    b = TokenBucket(2, 1)
    assert b.allow(0, 3) is False
    assert b.allow(1000, 2.5) is False
    assert b.available(1000) == 2


def test_available_does_not_change_state():
    b = TokenBucket(2, 1)
    b.allow(0, 2)
    assert b.available(1) == 1
    assert b.available(1) == 1
    assert b.available(0) == 0
    assert b.allow(1) is True
    assert b.allow(1) is False


def test_zero_rate_never_refills():
    b = TokenBucket(1, 0)
    assert b.allow(0) is True
    assert b.allow(1000) is False
    assert b.available(1000) == 0


def test_time_going_backwards_raises():
    b = TokenBucket(2, 1)
    b.allow(5)
    assert _raises(ValueError, b.allow, 4)
    assert _raises(ValueError, b.available, 4)
    assert b.allow(5) is True
    assert b.allow(5) is False


def test_first_call_any_time_and_equal_ok():
    b = TokenBucket(2, 1)
    assert b.available(-10) == 2
    assert b.allow(-10) is True
    assert b.allow(-10) is True
    assert b.allow(-9) is True


def test_invalid_args():
    assert _raises(ValueError, TokenBucket, 0, 1)
    assert _raises(ValueError, TokenBucket, -1, 1)
    assert _raises(ValueError, TokenBucket, 1, -1)
    assert _raises(ValueError, TokenBucket, True, 1)
    assert _raises(ValueError, TokenBucket, 1, True)
    assert _raises(ValueError, TokenBucket, "2", 1)
    b = TokenBucket(2, 1)
    assert _raises(ValueError, b.allow, 0, 0)
    assert _raises(ValueError, b.allow, 0, -1)
    assert _raises(ValueError, b.allow, 0, True)
