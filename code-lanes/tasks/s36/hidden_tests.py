def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_examples():
    assert count_set_bits(0, 3) == 4
    assert count_set_bits(5, 7) == 7
    assert count_set_bits(8, 8) == 1
    assert count_set_bits(4, 3) == 0

def test_zero_only():
    assert count_set_bits(0, 0) == 0

def test_single_values():
    for n in (1, 2, 3, 255, 256, 1023, 10 ** 9 + 7):
        assert count_set_bits(n, n) == bin(n).count("1")

def test_matches_bruteforce_small():
    for lo in range(0, 40):
        for hi in range(0, 70):
            exp = sum(bin(i).count("1") for i in range(lo, hi + 1))
            assert count_set_bits(lo, hi) == exp, (lo, hi)

def test_lo_gt_hi():
    assert count_set_bits(10, 0) == 0
    assert count_set_bits(10 ** 18, 5) == 0

def test_invalid_args():
    for lo, hi in ((-1, 5), (0, -1), (1.0, 5), (0, 5.5), ("1", 2), (None, 3), (True, 3), (0, True)):
        assert _raises(lambda: count_set_bits(lo, hi)), (lo, hi)

def test_invalid_even_if_empty_range():
    assert _raises(lambda: count_set_bits(5, -3))
    assert _raises(lambda: count_set_bits(-3, -5))

def test_powers_of_two_ranges():
    for k in range(1, 40):
        assert count_set_bits(0, (1 << k) - 1) == k * (1 << (k - 1))

def test_power_of_two_boundary():
    assert count_set_bits(0, 1 << 20) == 20 * (1 << 19) + 1
    assert count_set_bits(1 << 20, 1 << 20) == 1

def test_huge_range():
    n = 10 ** 18
    got = count_set_bits(0, n)
    # closed form check via a second decomposition
    assert got == count_set_bits(0, n // 2) + count_set_bits(n // 2 + 1, n)
    assert got > n

def test_huge_known_value():
    assert count_set_bits(0, (1 << 60) - 1) == 60 * (1 << 59)

def test_offset_range_huge():
    lo = 10 ** 17
    assert count_set_bits(lo, lo + 1000) == sum(bin(i).count("1") for i in range(lo, lo + 1001))

def test_lo_equals_hi_plus_one_nonzero():
    assert count_set_bits(9, 8) == 0

def test_additivity():
    assert count_set_bits(100, 5000) == count_set_bits(100, 777) + count_set_bits(778, 5000)

def test_beyond_64_bits():
    assert count_set_bits(0, (1 << 70) - 1) == 70 * (1 << 69)

def test_range_starting_at_one():
    assert count_set_bits(1, 7) == 12
