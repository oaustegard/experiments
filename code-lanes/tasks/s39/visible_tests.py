def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_examples():
    assert moving_average([1, 2, 3, 4], 2) == [1.0, 1.5, 2.5, 3.5]
    assert moving_average([2, None, 4], 2) == [2.0, 2.0, 4.0]
    assert moving_average([None, None, 6], 2) == [None, None, 6.0]
    assert moving_average([4, 8], 10) == [4.0, 6.0]


def test_empty():
    assert moving_average([], 3) == []


def test_window_one_is_identity_as_float():
    out = moving_average([1, None, 3], 1)
    assert out == [1.0, None, 3.0]
    assert isinstance(out[0], float)


def test_none_entries_skipped_in_mean():
    assert moving_average([1, None, None, 7], 3) == [1.0, 1.0, 1.0, 7.0]
    assert moving_average([1, None, 5, 9], 3) == [1.0, 1.0, 3.0, 7.0]


def test_all_none_window_gives_none():
    assert moving_average([5, None, None, None], 2) == [5.0, 5.0, None, None]


def test_same_length_and_floats():
    out = moving_average([0.5, 1.5, 2.5], 2)
    assert len(out) == 3
    assert out == [0.5, 1.0, 2.0]


def test_negative_values():
    assert moving_average([-2, 2, -4], 2) == [-2.0, 0.0, -1.0]


def test_not_modified():
    v = [1, None, 3]
    moving_average(v, 2)
    assert v == [1, None, 3]


def test_invalid_window_checked_first():
    assert _raises(ValueError, moving_average, [1, 2], 0)
    assert _raises(ValueError, moving_average, [1, 2], -3)
    assert _raises(ValueError, moving_average, [], 0)
    assert _raises(ValueError, moving_average, [1], True)
    assert _raises(ValueError, moving_average, [1], 2.0)
