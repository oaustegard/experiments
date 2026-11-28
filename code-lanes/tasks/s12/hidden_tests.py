def test_basic_piped():
    assert split_table_row("| a | b | c |") == ["a", "b", "c"]


def test_no_outer_pipes():
    assert split_table_row("x | y") == ["x", "y"]
    assert split_table_row("x|y|z") == ["x", "y", "z"]


def test_only_leading_pipe():
    assert split_table_row("| a | b") == ["a", "b"]


def test_only_trailing_pipe():
    assert split_table_row("a | b |") == ["a", "b"]


def test_empty_and_blank():
    assert split_table_row("") == []
    assert split_table_row("  \t ") == []


def test_single_pipe():
    assert split_table_row("|") == [""]
    assert split_table_row("  |  ") == [""]


def test_double_pipe():
    assert split_table_row("||") == [""]


def test_triple_pipe():
    assert split_table_row("|||") == ["", ""]


def test_empty_middle_cell():
    assert split_table_row("| a |  | c") == ["a", "", "c"]
    assert split_table_row("| a || c |") == ["a", "", "c"]


def test_empty_edge_cells_kept_beyond_outer_pipes():
    assert split_table_row("|| a |") == ["", "a"]
    assert split_table_row("| a ||") == ["a", ""]


def test_escaped_pipe():
    assert split_table_row("| a \\| b | c |") == ["a | b", "c"]


def test_escaped_pipe_only():
    assert split_table_row("a \\| b") == ["a | b"]
    assert split_table_row("\\|") == ["|"]


def test_trailing_escaped_pipe_not_stripped():
    assert split_table_row("| a \\|") == ["a |"]
    assert split_table_row("| a | b \\|") == ["a", "b |"]


def test_multiple_escaped_in_cell():
    assert split_table_row("| a\\|b\\|c | d |") == ["a|b|c", "d"]


def test_other_backslashes_kept():
    assert split_table_row("| a\\b | c\\n |") == ["a\\b", "c\\n"]
    assert split_table_row("| x\\ | y |") == ["x\\", "y"]


def test_double_backslash_before_pipe():
    # scan: first backslash is a plain char, second backslash + pipe is an escaped pipe
    assert split_table_row("a\\\\|b") == ["a\\|b"]


def test_whitespace_stripped_in_cells():
    assert split_table_row("|   a   |\tb\t|") == ["a", "b"]
    assert split_table_row("  | a | b |  ") == ["a", "b"]


def test_inner_whitespace_kept():
    assert split_table_row("| a  b | c d |") == ["a  b", "c d"]


def test_separator_row():
    assert split_table_row("|---|:--:|--:|") == ["---", ":--:", "--:"]


def test_single_cell():
    assert split_table_row("| only |") == ["only"]
    assert split_table_row("only") == ["only"]


def test_unicode():
    assert split_table_row("| café | € |") == ["café", "€"]


def test_spaces_around_escaped_pipe_stripped_after_unescape():
    assert split_table_row("| \\| a |") == ["| a"]
    assert split_table_row("| a \\| |") == ["a |"]
