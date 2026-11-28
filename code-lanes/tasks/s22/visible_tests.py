def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_example_unsorted_overlap():
    assert merge_intervals([(5, 6), (1, 3), (2, 4)]) == [(1, 4), (5, 6)]


def test_example_lists_touching_and_point():
    assert merge_intervals([[1, 3], [3, 5], [7, 7]]) == [(1, 5), (7, 7)]


def test_example_contained():
    assert merge_intervals([(1, 10), (2, 3)]) == [(1, 10)]


def test_empty():
    assert merge_intervals([]) == []


def test_near_miss_does_not_merge():
    assert merge_intervals([(1, 3), (4, 5)]) == [(1, 3), (4, 5)]


def test_outputs_are_tuples():
    out = merge_intervals([[1, 2], [5, 6]])
    assert out == [(1, 2), (5, 6)]
    assert all(type(x) is tuple for x in out)


def test_invalid_pair_raises_even_if_rest_fine():
    assert _raises(ValueError, merge_intervals, [(1, 2), (5, 4)])
    assert _raises(ValueError, merge_intervals, [(3, 1)])


def test_input_not_modified():
    data = [(5, 6), (1, 3), (2, 4)]
    merge_intervals(data)
    assert data == [(5, 6), (1, 3), (2, 4)]


def test_chain_and_negative_floats():
    assert merge_intervals([(-2.5, -1), (-1, 0.5), (0.5, 1), (3, 4)]) == [(-2.5, 1), (3, 4)]
