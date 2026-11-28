def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert window_ranges([1, 3, 2, 5, 4], 3) == [2, 3, 3]
    assert window_ranges([4, 4, 4], 2) == [0, 0]
    assert window_ranges([7], 1) == [0]
    assert window_ranges([1, 2], 5) == []


def test_k_equals_n():
    assert window_ranges([3, 9, 1, 5], 4) == [8]


def test_k_one_all_zero():
    assert window_ranges([5, 1, 9], 1) == [0, 0, 0]


def test_decreasing_and_negative():
    assert window_ranges([5, 3, 1, -1], 2) == [2, 2, 2]
    assert window_ranges([-3, -7, -1], 2) == [4, 6]


def test_floats():
    assert window_ranges([0.5, 2.0, 1.0], 2) == [1.5, 1.0]


def test_empty_list():
    assert window_ranges([], 3) == []


def test_invalid_k_checked_first():
    assert _raises(ValueError, window_ranges, [1, 2, 3], 0)
    assert _raises(ValueError, window_ranges, [1, 2, 3], -1)
    assert _raises(ValueError, window_ranges, [], 0)
    assert _raises(ValueError, window_ranges, [1, 2], True)
    assert _raises(ValueError, window_ranges, [1, 2], 1.0)
    assert _raises(ValueError, window_ranges, [], "2")


def test_input_not_modified():
    a = [4, 1, 7, 2]
    window_ranges(a, 2)
    assert a == [4, 1, 7, 2]
