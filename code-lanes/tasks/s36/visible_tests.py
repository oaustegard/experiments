def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert count_set_bits(0, 3) == 4
    assert count_set_bits(5, 7) == 7
    assert count_set_bits(8, 8) == 1
    assert count_set_bits(4, 3) == 0


def test_zero_only():
    assert count_set_bits(0, 0) == 0


def test_brute_force_small_ranges():
    for lo, hi in [(0, 100), (13, 77), (1, 1), (64, 128), (255, 256), (1000, 1100)]:
        expected = sum(bin(i).count("1") for i in range(lo, hi + 1))
        assert count_set_bits(lo, hi) == expected, (lo, hi)


def test_powers_of_two():
    assert count_set_bits(0, 7) == 12
    assert count_set_bits(0, 15) == 32
    assert count_set_bits(0, 2**20 - 1) == 20 * 2**19


def test_huge_range_fast():
    assert count_set_bits(0, 2**60 - 1) == 60 * 2**59
    assert count_set_bits(2**59, 2**60 - 1) == 2**59 + 59 * 2**58


def test_empty_range_not_error():
    assert count_set_bits(10, 0) == 0
    assert count_set_bits(10**18, 5) == 0


def test_invalid_args():
    assert _raises(ValueError, count_set_bits, -1, 5)
    assert _raises(ValueError, count_set_bits, True, 5)
    assert _raises(ValueError, count_set_bits, 0, 1.0)
    assert _raises(ValueError, count_set_bits, "0", 5)
    assert _raises(ValueError, count_set_bits, 0, False)
