def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


A = [1, 3, 3, 8]


def test_examples():
    assert floor_ceil(A, 5) == (3, 8)
    assert floor_ceil(A, 3) == (3, 3)
    assert floor_ceil(A, 0) == (None, 1)
    assert floor_ceil(A, 9) == (8, None)


def test_empty():
    assert floor_ceil([], 4) == (None, None)


def test_exact_ends():
    assert floor_ceil(A, 1) == (1, 1)
    assert floor_ceil(A, 8) == (8, 8)


def test_single_element():
    assert floor_ceil([5], 5) == (5, 5)
    assert floor_ceil([5], 4) == (None, 5)
    assert floor_ceil([5], 6) == (5, None)


def test_float_query():
    assert floor_ceil(A, 2.5) == (1, 3)
    assert floor_ceil([1.5, 2.5], 2) == (1.5, 2.5)


def test_negative_numbers():
    assert floor_ceil([-5, -2, 0, 4], -3) == (-5, -2)
    assert floor_ceil([-5, -2, 0, 4], -6) == (None, -5)


def test_duplicates_value():
    assert floor_ceil([2, 2, 2, 2], 2) == (2, 2)
    assert floor_ceil([2, 2, 2, 2], 3) == (2, None)


def test_list_not_modified():
    a = [1, 3, 3, 8]
    floor_ceil(a, 4)
    assert a == [1, 3, 3, 8]
