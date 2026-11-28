def test_spec_examples():
    assert split_table_row("| a | b | c |") == ["a", "b", "c"]
    assert split_table_row("x | y") == ["x", "y"]
    assert split_table_row("| a \\| b | c |") == ["a | b", "c"]
    assert split_table_row("| a |  | c") == ["a", "", "c"]
    assert split_table_row("   ") == []
    assert split_table_row("|") == [""]


def test_empty_and_whitespace():
    assert split_table_row("") == []
    assert split_table_row("\t \n") == []


def test_surrounding_whitespace_stripped():
    assert split_table_row("   | a | b |   ") == ["a", "b"]
    assert split_table_row("  x  |  y  ") == ["x", "y"]
    assert split_table_row("|   a   |") == ["a"]


def test_single_cell():
    assert split_table_row("abc") == ["abc"]
    assert split_table_row("| abc") == ["abc"]
    assert split_table_row("| abc |") == ["abc"]


def test_empty_cells():
    assert split_table_row("|a||") == ["a", ""]
    assert split_table_row("| | |") == ["", ""]
    assert split_table_row("|  |  |  |") == ["", "", ""]
    assert split_table_row("a||b") == ["a", "", "b"]


def test_escaped_pipes():
    assert split_table_row("a \\| b") == ["a | b"]
    assert split_table_row("| \\|\\| |") == ["||"]
    assert split_table_row("| x | y \\|") == ["x", "y |"]
    assert split_table_row("| a \\| b \\| c | d |") == ["a | b | c", "d"]


def test_backslash_before_other_char_is_plain():
    assert split_table_row("| a\\b | c\\ |") == ["a\\b", "c\\"]
    assert split_table_row("| a \\\\| b |") == ["a \\| b"]


def test_inner_whitespace_kept():
    assert split_table_row("| a  b | c d |") == ["a  b", "c d"]
