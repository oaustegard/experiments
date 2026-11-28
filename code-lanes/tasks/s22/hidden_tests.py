def test_basic_unsorted():
    assert merge_intervals([(5, 6), (1, 3), (2, 4)]) == [(1, 4), (5, 6)]

def test_empty():
    assert merge_intervals([]) == []

def test_single():
    assert merge_intervals([(2, 9)]) == [(2, 9)]

def test_touching_merges():
    assert merge_intervals([(1, 3), (3, 5)]) == [(1, 5)]

def test_gap_does_not_merge():
    assert merge_intervals([(1, 3), (4, 5)]) == [(1, 3), (4, 5)]

def test_contained():
    assert merge_intervals([(1, 10), (2, 3), (4, 5)]) == [(1, 10)]

def test_lists_in_tuples_out():
    out = merge_intervals([[1, 3], [3, 5], [7, 7]])
    assert out == [(1, 5), (7, 7)]
    assert all(type(x) is tuple for x in out)

def test_point_intervals():
    assert merge_intervals([(4, 4), (4, 4)]) == [(4, 4)]
    assert merge_intervals([(1, 1), (2, 2)]) == [(1, 1), (2, 2)]
    assert merge_intervals([(1, 3), (3, 3)]) == [(1, 3)]

def test_invalid_raises():
    try:
        merge_intervals([(1, 2), (5, 4)])
    except ValueError:
        return
    assert False

def test_invalid_even_if_inside_other():
    try:
        merge_intervals([(0, 100), (9, 3)])
    except ValueError:
        return
    assert False

def test_input_not_modified():
    data = [(5, 6), (1, 3), (2, 4)]
    merge_intervals(data)
    assert data == [(5, 6), (1, 3), (2, 4)]

def test_negative_and_float():
    assert merge_intervals([(-5, -1), (-2, 0), (0.5, 1.5)]) == [(-5, 0), (0.5, 1.5)]

def test_chain_merge():
    assert merge_intervals([(1, 2), (2, 3), (3, 4), (4, 5)]) == [(1, 5)]

def test_identical():
    assert merge_intervals([(1, 2), (1, 2), (1, 2)]) == [(1, 2)]

def test_same_start_different_end():
    assert merge_intervals([(1, 9), (1, 2), (1, 5)]) == [(1, 9)]

def test_end_extension_not_shrunk():
    assert merge_intervals([(1, 10), (2, 5), (6, 7), (9, 12)]) == [(1, 12)]

def test_large():
    data = [(i * 3, i * 3 + 1) for i in range(5000)]
    assert merge_intervals(data) == data
