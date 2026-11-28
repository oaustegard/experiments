def test_basic():
    assert moving_average([1, 2, 3, 4], 2) == [1.0, 1.5, 2.5, 3.5]

def test_missing_skipped():
    assert moving_average([2, None, 4], 2) == [2.0, 2.0, 4.0]

def test_leading_none():
    assert moving_average([None, None, 6], 2) == [None, None, 6.0]

def test_window_larger_than_list():
    assert moving_average([4, 8], 10) == [4.0, 6.0]

def test_empty():
    assert moving_average([], 3) == []

def test_bad_window():
    for bad in (0, -1, 1.5, "2", None, True):
        try:
            moving_average([1, 2], bad)
        except ValueError:
            continue
        assert False, bad

def test_bad_window_empty_values():
    try:
        moving_average([], 0)
    except ValueError:
        return
    assert False

def test_window_one():
    assert moving_average([5, None, 7], 1) == [5.0, None, 7.0]

def test_all_none():
    assert moving_average([None, None, None], 2) == [None, None, None]

def test_window_of_all_none_after_numbers():
    assert moving_average([8, None, None, None], 2) == [8.0, 8.0, None, None]

def test_none_not_counted_in_denominator():
    assert moving_average([6, None, None, 3], 4) == [6.0, 6.0, 6.0, 4.5]

def test_zero_values_are_numbers():
    assert moving_average([0, 0, None, 4], 3) == [0.0, 0.0, 0.0, 2.0]

def test_returns_floats():
    r = moving_average([2, 4], 2)
    assert all(type(x) is float for x in r)

def test_negative_and_float_inputs():
    assert moving_average([-2, 2, 0.5], 2) == [-2.0, 0.0, 1.25]

def test_not_modified():
    v = [1, None, 3]
    moving_average(v, 2)
    assert v == [1, None, 3]

def test_window_equals_length():
    assert moving_average([1, 2, 3, 6], 4) == [1.0, 1.5, 2.0, 3.0]

def test_long_window_slides():
    v = list(range(1, 101))
    r = moving_average(v, 10)
    assert r[0] == 1.0 and r[9] == 5.5 and r[10] == 6.5 and r[99] == 95.5

def test_large_input_speed():
    v = [1] * 20000
    r = moving_average(v, 50)
    assert len(r) == 20000 and r[-1] == 1.0
