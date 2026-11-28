def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_example_square():
    assert spiral_order([[1, 2, 3], [4, 5, 6], [7, 8, 9]]) == [1, 2, 3, 6, 9, 8, 7, 4, 5]


def test_example_wide():
    assert spiral_order([[1, 2, 3, 4], [5, 6, 7, 8]]) == [1, 2, 3, 4, 8, 7, 6, 5]


def test_example_column():
    assert spiral_order([[1], [2], [3]]) == [1, 2, 3]


def test_empty_cases():
    assert spiral_order([]) == []
    assert spiral_order([[]]) == []


def test_single_row_and_cell():
    assert spiral_order([[1, 2, 3]]) == [1, 2, 3]
    assert spiral_order([[7]]) == [7]


def test_tall_matrix():
    assert spiral_order([[1, 2], [3, 4], [5, 6]]) == [1, 2, 4, 6, 5, 3]


def test_four_by_four():
    m = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]]
    assert spiral_order(m) == [1, 2, 3, 4, 8, 12, 16, 15, 14, 13, 9, 5, 6, 7, 11, 10]


def test_ragged_raises():
    assert _raises(ValueError, spiral_order, [[1, 2], [3]])
    assert _raises(ValueError, spiral_order, [[1], [2, 3]])


def test_not_modified_and_any_values():
    m = [["a", None], [3.5, (1,)]]
    copy = [row[:] for row in m]
    assert spiral_order(m) == ["a", None, (1,), 3.5]
    assert m == copy
