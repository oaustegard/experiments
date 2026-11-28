def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_example():
    b = TokenBucket(2, 1)
    assert [b.allow(0), b.allow(0), b.allow(0)] == [True, True, False]
    assert b.available(0.5) == 0.5
    assert b.allow(1) is True
    assert b.allow(1) is False

def test_bad_params():
    for c, r in ((0, 1), (-1, 1), (1, -1), (True, 1), (1, True), ("2", 1), (1, "1"), (None, 1), (1, None)):
        assert _raises(lambda: TokenBucket(c, r)), (c, r)

def test_zero_rate_allowed():
    b = TokenBucket(2, 0)
    assert b.allow(0) and b.allow(10) and not b.allow(1000)

def test_starts_full_any_first_time():
    b = TokenBucket(3, 1)
    assert b.available(1000) == 3
    assert b.allow(1000, 3) is True
    assert b.allow(1000) is False

def test_refill_cap():
    b = TokenBucket(2, 1)
    b.allow(0, 2)
    assert b.available(100) == 2
    assert b.allow(100, 2) is True
    assert b.allow(100) is False

def test_denied_keeps_tokens():
    b = TokenBucket(4, 1)
    assert b.allow(0, 3) is True       # 1 left
    assert b.allow(1, 3) is False      # 2 available, denied
    assert b.available(1) == 2
    assert b.allow(2, 3) is True       # 3 available now
    assert b.available(2) == 0

def test_cost_above_capacity():
    b = TokenBucket(5, 100)
    assert b.allow(0, 6) is False
    assert b.available(0) == 5
    assert b.allow(0, 5) is True

def test_bad_cost():
    b = TokenBucket(2, 1)
    for bad in (0, -1, "1", None, True):
        assert _raises(lambda: b.allow(0, bad)), bad
    assert b.available(0) == 2

def test_time_backwards_allow():
    b = TokenBucket(2, 1)
    b.allow(5)
    assert _raises(lambda: b.allow(4))
    assert b.available(5) == 1

def test_time_backwards_available():
    b = TokenBucket(2, 1)
    b.allow(5)
    assert _raises(lambda: b.available(4.5))
    assert b.available(5) == 1

def test_available_does_not_advance_clock():
    b = TokenBucket(2, 1)
    b.allow(0, 2)
    assert b.available(10) == 2
    assert b.available(1) == 1       # earlier than a previous available() is fine
    assert b.allow(1) is True

def test_available_does_not_consume():
    b = TokenBucket(3, 1)
    for _ in range(5):
        assert b.available(0) == 3
    assert b.allow(0, 3) is True

def test_equal_timestamps():
    b = TokenBucket(2, 1)
    assert b.allow(3) and b.allow(3) and not b.allow(3)

def test_fractional_accrual():
    b = TokenBucket(1, 0.5)
    assert b.allow(0) is True
    assert b.allow(1) is False       # 0.5 tokens
    assert b.available(1) == 0.5
    assert b.allow(2) is True        # 1.0 tokens
    assert b.available(2) == 0

def test_float_capacity_and_cost():
    b = TokenBucket(2.5, 1)
    assert b.allow(0, 1.5) is True
    assert b.available(0) == 1.0
    assert b.allow(0, 1.5) is False
    assert b.allow(0.5, 1.5) is True
    assert b.available(0.5) == 0

def test_negative_timestamps():
    b = TokenBucket(1, 1)
    assert b.allow(-10) is True
    assert b.allow(-9) is True
    assert b.allow(-9) is False

def test_bad_time_type():
    b = TokenBucket(1, 1)
    for bad in ("1", None):
        assert _raises(lambda: b.allow(bad)), bad
        assert _raises(lambda: b.available(bad)), bad

def test_independent_instances():
    a = TokenBucket(1, 0); c = TokenBucket(1, 0)
    assert a.allow(0) is True
    assert c.allow(0) is True

def test_steady_stream():
    b = TokenBucket(5, 2)
    results = [b.allow(i * 0.5) for i in range(20)]   # one request each 0.5s = exactly the rate
    assert all(results)
    b2 = TokenBucket(5, 2)
    results2 = [b2.allow(i * 0.25) for i in range(40)]  # twice the rate
    assert results2.count(False) > 0 and results2[:5] == [True] * 5
