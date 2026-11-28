def test_example1():
    assert top_k_frequent(["b", "a", "b", "c", "c", "a", "d"], 2) == ["a", "b"]

def test_example2():
    assert top_k_frequent([3, 1, 3, 2, 3, 2], 2) == [3, 2]

def test_k_larger():
    assert top_k_frequent([5, 5], 4) == [5]
    assert top_k_frequent([2, 1, 1], 10) == [1, 2]

def test_empty():
    assert top_k_frequent([], 3) == []

def test_k_zero():
    assert top_k_frequent([1, 2, 3], 0) == []

def test_bad_k():
    for bad in (-1, 1.0, "2", None, True):
        try:
            top_k_frequent([1], bad)
        except ValueError:
            continue
        assert False, bad

def test_bad_k_with_empty_items():
    try:
        top_k_frequent([], -1)
    except ValueError:
        return
    assert False

def test_all_tied_sorted_ascending():
    assert top_k_frequent(["z", "m", "a", "q"], 3) == ["a", "m", "q"]
    assert top_k_frequent([9, 4, 7, 1], 4) == [1, 4, 7, 9]

def test_tie_not_by_first_appearance():
    assert top_k_frequent(["b", "b", "a", "a"], 1) == ["a"]

def test_count_beats_value():
    assert top_k_frequent([1, 2, 2, 2, 3, 3], 3) == [2, 3, 1]

def test_input_unmodified():
    d = [3, 1, 3, 2]
    top_k_frequent(d, 2)
    assert d == [3, 1, 3, 2]

def test_k_equals_distinct():
    assert top_k_frequent([1, 1, 2, 3, 3, 3], 3) == [3, 1, 2]

def test_negative_ints_ties():
    assert top_k_frequent([-1, -2, -1, -2, 0], 3) == [-2, -1, 0]

def test_string_ordering_case():
    assert top_k_frequent(["b", "B"], 2) == ["B", "b"]

def test_large():
    data = [i % 100 for i in range(20000)] + [7] * 5
    r = top_k_frequent(data, 3)
    assert r == [7, 0, 1]

def test_single_item():
    assert top_k_frequent(["x"], 1) == ["x"]
