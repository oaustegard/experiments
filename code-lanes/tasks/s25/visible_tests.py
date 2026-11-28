def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_example_strings():
    assert top_k_frequent(["b", "a", "b", "c", "c", "a", "d"], 2) == ["a", "b"]


def test_example_ints():
    assert top_k_frequent([3, 1, 3, 2, 3, 2], 2) == [3, 2]


def test_example_k_too_large():
    assert top_k_frequent([5, 5], 4) == [5]


def test_k_zero_and_empty():
    assert top_k_frequent([1, 2, 2], 0) == []
    assert top_k_frequent([], 3) == []


def test_all_distinct_returns_sorted():
    assert top_k_frequent([9, 4, 7, 1], 10) == [1, 4, 7, 9]


def test_frequency_beats_value():
    assert top_k_frequent(["z", "z", "z", "a", "b"], 1) == ["z"]
    assert top_k_frequent(["z", "z", "z", "a", "b", "b"], 3) == ["z", "b", "a"]


def test_invalid_k():
    assert _raises(ValueError, top_k_frequent, [1, 2], -1)
    assert _raises(ValueError, top_k_frequent, [1, 2], 1.0)
    assert _raises(ValueError, top_k_frequent, [1, 2], True)
    assert _raises(ValueError, top_k_frequent, [1, 2], "2")


def test_items_not_modified():
    data = [3, 1, 3, 2]
    top_k_frequent(data, 2)
    assert data == [3, 1, 3, 2]
