def test_spec_examples():
    assert diff_size(["a", "b", "c"], ["a", "c"]) == 1
    assert diff_size(["a", "b"], ["b", "a"]) == 2
    assert diff_size(["x  ", "", "y"], ["x", "y", "   "]) == 0
    assert diff_size([], ["p", "q"]) == 2
    assert diff_size(["  a"], ["a"]) == 2


def test_empty_cases():
    assert diff_size([], []) == 0
    assert diff_size(["a", "b", "c"], []) == 3
    assert diff_size([], ["", "  ", "\t"]) == 0
    assert diff_size(["", " "], []) == 0


def test_identical():
    assert diff_size(["a", "b", "c"], ["a", "b", "c"]) == 0


def test_insert_delete_replace():
    assert diff_size(["a", "c"], ["a", "b", "c"]) == 1
    assert diff_size(["a", "b", "c"], ["a", "x", "c"]) == 2
    assert diff_size(["a", "b"], ["c", "d"]) == 4
    assert diff_size(["a"], ["a", "b", "c"]) == 2


def test_minimal_not_greedy():
    assert diff_size(["a", "b", "c", "d"], ["b", "c", "d", "a"]) == 2
    assert diff_size(["x", "a", "b", "c"], ["a", "b", "c", "y"]) == 2
    assert diff_size(["a", "b", "c", "a", "b"], ["b", "a", "c", "b", "a"]) == 4


def test_duplicates():
    assert diff_size(["a", "a"], ["a"]) == 1
    assert diff_size(["a", "a", "a"], ["a", "a", "a"]) == 0
    assert diff_size(["a", "b", "a"], ["a", "a"]) == 1


def test_normalisation():
    assert diff_size(["a \t", "b"], ["a", "b "]) == 0
    assert diff_size(["a", "", "", "b"], ["a", "b"]) == 0
    assert diff_size(["a"], ["A"]) == 2
    assert diff_size(["a b"], ["a  b"]) == 2
    assert diff_size(["a", "  ", "b"], ["a", "c", "b"]) == 1


def test_inputs_not_modified():
    a = ["x  ", "", "y"]
    b = ["y", "   ", "z"]
    diff_size(a, b)
    assert a == ["x  ", "", "y"]
    assert b == ["y", "   ", "z"]
