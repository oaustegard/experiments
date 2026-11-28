A = [1, 3, 3, 8]

def test_between():
    assert floor_ceil(A, 5) == (3, 8)

def test_present_duplicate():
    assert floor_ceil(A, 3) == (3, 3)

def test_below_all():
    assert floor_ceil(A, 0) == (None, 1)

def test_above_all():
    assert floor_ceil(A, 9) == (8, None)

def test_empty():
    assert floor_ceil([], 4) == (None, None)

def test_single_element():
    assert floor_ceil([5], 5) == (5, 5)
    assert floor_ceil([5], 4) == (None, 5)
    assert floor_ceil([5], 6) == (5, None)

def test_ends():
    assert floor_ceil(A, 1) == (1, 1)
    assert floor_ceil(A, 8) == (8, 8)

def test_all_equal():
    assert floor_ceil([2, 2, 2, 2], 2) == (2, 2)
    assert floor_ceil([2, 2, 2, 2], 1) == (None, 2)
    assert floor_ceil([2, 2, 2, 2], 3) == (2, None)

def test_negative_and_float():
    assert floor_ceil([-5, -1.5, 0, 2.5], -2) == (-5, -1.5)
    assert floor_ceil([-5, -1.5, 0, 2.5], 1) == (0, 2.5)
    assert floor_ceil([-5, -1.5, 0, 2.5], -1.5) == (-1.5, -1.5)

def test_float_query_between_ints():
    assert floor_ceil([1, 2, 3], 2.5) == (2, 3)

def test_not_modified():
    a = [1, 2, 3]
    floor_ceil(a, 2)
    assert a == [1, 2, 3]

def test_returns_tuple():
    assert type(floor_ceil([1], 1)) is tuple

def test_exhaustive_small():
    a = [0, 2, 2, 4, 7, 7, 7, 9]
    for x in range(-2, 12):
        le = [v for v in a if v <= x]
        ge = [v for v in a if v >= x]
        assert floor_ceil(a, x) == (max(le) if le else None, min(ge) if ge else None), x

def test_large_many_calls():
    a = list(range(0, 2_000_000, 2))
    for q in range(1, 40000, 3):
        f, c = floor_ceil(a, q)
        if q % 2 == 0:
            assert (f, c) == (q, q)
        else:
            assert (f, c) == (q - 1, q + 1)

def test_zero_and_bool_free():
    assert floor_ceil([0, 1], 0) == (0, 0)
    assert floor_ceil([-1, 0], 0) == (0, 0)
