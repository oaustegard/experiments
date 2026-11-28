def test_identical():
    assert diff_size(["a", "b"], ["a", "b"]) == 0


def test_both_empty():
    assert diff_size([], []) == 0


def test_one_empty():
    assert diff_size([], ["p", "q"]) == 2
    assert diff_size(["p", "q", "r"], []) == 3


def test_single_deletion():
    assert diff_size(["a", "b", "c"], ["a", "c"]) == 1


def test_single_insertion():
    assert diff_size(["a", "c"], ["a", "b", "c"]) == 1


def test_replace_costs_two():
    assert diff_size(["a", "b", "c"], ["a", "X", "c"]) == 2


def test_swap_costs_two():
    assert diff_size(["a", "b"], ["b", "a"]) == 2


def test_reverse():
    assert diff_size(["a", "b", "c"], ["c", "b", "a"]) == 4


def test_trailing_whitespace_ignored():
    assert diff_size(["x  ", "y\t"], ["x", "y"]) == 0


def test_blank_lines_dropped():
    assert diff_size(["x  ", "", "y"], ["x", "y", "   "]) == 0
    assert diff_size(["", "", ""], []) == 0
    assert diff_size(["\t", " "], [""]) == 0


def test_leading_whitespace_significant():
    assert diff_size(["  a"], ["a"]) == 2
    assert diff_size(["\ta"], ["    a"]) == 2


def test_case_significant():
    assert diff_size(["Abc"], ["abc"]) == 2


def test_duplicates():
    assert diff_size(["a", "a", "a"], ["a"]) == 2
    assert diff_size(["a", "b", "a"], ["a", "a"]) == 1


def test_repeated_pattern_lcs():
    assert diff_size(list("abcbdab"), list("bdcaba")) == 7 + 6 - 2 * 4


def test_interleaved():
    assert diff_size(["1", "2", "3", "4"], ["2", "4", "5"]) == 3


def test_disjoint():
    assert diff_size(["a", "b"], ["c", "d", "e"]) == 5


def test_prefix_suffix():
    assert diff_size(["h", "m", "t"], ["h", "a", "b", "m", "t", "z"]) == 3


def test_does_not_mutate():
    a = ["a ", "", "b"]
    b = ["b", ""]
    diff_size(a, b)
    assert a == ["a ", "", "b"] and b == ["b", ""]


def test_symmetric():
    a = ["a", "b", "c", "d"]
    b = ["b", "d", "e"]
    assert diff_size(a, b) == diff_size(b, a)


def test_inner_whitespace_kept():
    assert diff_size(["a  b"], ["a b"]) == 2


def test_larger_input():
    a = ["line%d" % i for i in range(300)]
    b = ["line%d" % i for i in range(0, 300, 2)]
    assert diff_size(a, b) == 150
