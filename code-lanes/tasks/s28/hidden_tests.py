def test_3x3():
    assert spiral_order([[1, 2, 3], [4, 5, 6], [7, 8, 9]]) == [1, 2, 3, 6, 9, 8, 7, 4, 5]

def test_2x4():
    assert spiral_order([[1, 2, 3, 4], [5, 6, 7, 8]]) == [1, 2, 3, 4, 8, 7, 6, 5]

def test_column():
    assert spiral_order([[1], [2], [3]]) == [1, 2, 3]

def test_row():
    assert spiral_order([[1, 2, 3, 4]]) == [1, 2, 3, 4]

def test_single():
    assert spiral_order([[7]]) == [7]

def test_empty():
    assert spiral_order([]) == []
    assert spiral_order([[]]) == []
    assert spiral_order([[], [], []]) == []

def test_ragged():
    for m in ([[1, 2], [3]], [[1], [2, 3]], [[1, 2], [3, 4], [5]]):
        try:
            spiral_order(m)
        except ValueError:
            continue
        assert False, m

def test_4x4():
    m = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]]
    assert spiral_order(m) == [1, 2, 3, 4, 8, 12, 16, 15, 14, 13, 9, 5, 6, 7, 11, 10]

def test_4x2():
    assert spiral_order([[1, 2], [3, 4], [5, 6], [7, 8]]) == [1, 2, 4, 6, 8, 7, 5, 3]

def test_3x4():
    m = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]]
    assert spiral_order(m) == [1, 2, 3, 4, 8, 12, 11, 10, 9, 5, 6, 7]

def test_5x3_odd_inner_column():
    m = [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12], [13, 14, 15]]
    assert spiral_order(m) == [1, 2, 3, 6, 9, 12, 15, 14, 13, 10, 7, 4, 5, 8, 11]

def test_3x5_odd_inner_row():
    m = [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15]]
    assert spiral_order(m) == [1, 2, 3, 4, 5, 10, 15, 14, 13, 12, 11, 6, 7, 8, 9]

def test_not_modified():
    m = [[1, 2], [3, 4]]
    spiral_order(m)
    assert m == [[1, 2], [3, 4]]

def test_arbitrary_values():
    assert spiral_order([["a", None], [(1,), 2.5]]) == ["a", None, 2.5, (1,)]

def test_duplicates():
    assert spiral_order([[0, 0], [0, 0]]) == [0, 0, 0, 0]

def test_large_count():
    n = 300
    m = [[i * n + j for j in range(n)] for i in range(n)]
    r = spiral_order(m)
    assert len(r) == n * n and sorted(r) == list(range(n * n))
    assert r[:3] == [0, 1, 2] and r[n - 1] == n - 1 and r[n] == 2 * n - 1
