def test_example():
    assert window_ranges([1, 3, 2, 5, 4], 3) == [2, 3, 3]

def test_equal():
    assert window_ranges([4, 4, 4], 2) == [0, 0]

def test_single():
    assert window_ranges([7], 1) == [0]

def test_k_too_big():
    assert window_ranges([1, 2], 5) == []

def test_empty():
    assert window_ranges([], 3) == []

def test_bad_k():
    for bad in (0, -1, 2.0, "2", None, True):
        try:
            window_ranges([1, 2, 3], bad)
        except ValueError:
            continue
        assert False, bad

def test_bad_k_with_empty():
    try:
        window_ranges([], 0)
    except ValueError:
        return
    assert False

def test_k_equals_len():
    assert window_ranges([3, 9, 1, 4], 4) == [8]

def test_k_one_all_zero():
    assert window_ranges([5, 1, 9], 1) == [0, 0, 0]

def test_decreasing():
    assert window_ranges([9, 7, 5, 3, 1], 2) == [2, 2, 2, 2]
    assert window_ranges([9, 7, 5, 3, 1], 3) == [4, 4, 4]

def test_negative_and_float():
    assert window_ranges([-3, 2.5, -1, 0], 2) == [5.5, 3.5, 1]

def test_extreme_leaves_window():
    assert window_ranges([10, 1, 1, 1, 1, 10], 3) == [9, 0, 0, 9]

def test_min_leaves_window():
    assert window_ranges([0, 5, 5, 5, 5], 3) == [5, 0, 0]

def test_duplicates_extremes():
    assert window_ranges([2, 2, 8, 8, 2, 2], 2) == [0, 6, 0, 6, 0]

def test_not_modified():
    a = [3, 1, 2]
    window_ranges(a, 2)
    assert a == [3, 1, 2]

def test_matches_bruteforce():
    import random
    rnd = random.Random(7)
    for _ in range(200):
        n = rnd.randint(0, 30)
        a = [rnd.randint(-20, 20) for _ in range(n)]
        k = rnd.randint(1, 8)
        exp = [max(a[i:i + k]) - min(a[i:i + k]) for i in range(n - k + 1)] if k <= n else []
        assert window_ranges(a, k) == exp

def test_large_linear():
    import random
    rnd = random.Random(1)
    a = [rnd.randint(0, 10 ** 6) for _ in range(100000)]
    r = window_ranges(a, 1000)
    assert len(r) == 99001
    assert r[0] == max(a[:1000]) - min(a[:1000])
    assert r[-1] == max(a[-1000:]) - min(a[-1000:])
