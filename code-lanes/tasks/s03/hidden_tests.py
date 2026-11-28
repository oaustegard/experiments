def test_literal():
    assert glob_match("abc", "abc")
    assert not glob_match("abc", "abd")
    assert not glob_match("abc", "abcd")
    assert not glob_match("abc", "ab")


def test_empty():
    assert glob_match("", "")
    assert not glob_match("", "a")
    assert not glob_match("a", "")
    assert glob_match("*", "")
    assert not glob_match("?", "")


def test_star():
    assert glob_match("*.py", "main.py")
    assert glob_match("*.py", ".py")
    assert not glob_match("*.py", "main.pyc")
    assert glob_match("a*c", "abbbc")
    assert glob_match("a*c", "ac")
    assert glob_match("a*b*c", "aXbYbZc")
    assert not glob_match("a*b*c", "aXbYbZ")


def test_star_crosses_slash():
    assert glob_match("*.py", "a/b/main.py")
    assert glob_match("a/*/c", "a/b/x/c")


def test_multiple_stars():
    assert glob_match("**", "anything")
    assert glob_match("a**b", "ab")
    assert glob_match("*a*a*a*", "banana")
    assert not glob_match("*a*a*a*a*", "banana")


def test_backtracking():
    assert glob_match("*ab", "aabab")
    assert glob_match("*abc*abd", "abcabcabd")
    assert not glob_match("*abc", "abcabd")


def test_question():
    assert glob_match("a?c", "abc")
    assert not glob_match("a?c", "ac")
    assert not glob_match("a?c", "abbc")
    assert glob_match("???", "xyz")
    assert glob_match("?", "/")


def test_set_basic():
    assert glob_match("[abc]", "b")
    assert not glob_match("[abc]", "d")
    assert not glob_match("[abc]", "")
    assert not glob_match("[abc]", "ab")


def test_set_range():
    assert glob_match("file[0-9]?.txt", "file7x.txt")
    assert not glob_match("file[0-9]?.txt", "fileax.txt")
    assert glob_match("[a-cx-z]", "y")
    assert not glob_match("[a-cx-z]", "m")
    assert glob_match("[a-c]", "c")
    assert glob_match("[a-c]", "a")


def test_set_negation():
    assert not glob_match("[!a-c]*", "apple")
    assert glob_match("[!a-c]*", "dog")
    assert glob_match("[!a]", "b")
    assert not glob_match("[!a]", "a")
    assert not glob_match("[!a]", "")


def test_set_dash_literal():
    assert glob_match("[-a]", "-")
    assert glob_match("[a-]", "-")
    assert glob_match("[a-]", "a")
    assert not glob_match("[a-]", "b")


def test_set_reversed_range():
    assert not glob_match("[z-a]", "m")
    assert not glob_match("[z-a]", "z")


def test_set_bracket_first():
    assert glob_match("[]a]", "]")
    assert glob_match("[]a]", "a")
    assert not glob_match("[]a]", "b")
    assert glob_match("[!]a]", "b")
    assert not glob_match("[!]a]", "]")


def test_unclosed_bracket_literal():
    assert glob_match("[abc", "[abc")
    assert not glob_match("[abc", "a")
    assert glob_match("a[", "a[")
    assert glob_match("[", "[")
    assert glob_match("[]", "[]")
    assert glob_match("x[!", "x[!")


def test_backslash_escape():
    assert glob_match("a\\*b", "a*b")
    assert not glob_match("a\\*b", "axb")
    assert glob_match("\\?", "?")
    assert not glob_match("\\?", "x")
    assert glob_match("\\[a]", "[a]")
    assert glob_match("\\\\", "\\")


def test_trailing_backslash():
    assert glob_match("ab\\", "ab\\")
    assert not glob_match("ab\\", "ab")


def test_backslash_in_set_literal():
    assert glob_match("[\\]", "\\")
    assert glob_match("[\\a]b", "ab")
    assert glob_match("[\\a]b", "\\b")


def test_star_literal_inside_set():
    assert glob_match("[*]", "*")
    assert not glob_match("[*]", "a")
    assert glob_match("[?]", "?")


def test_case_sensitive():
    assert not glob_match("abc", "ABC")
    assert not glob_match("[a-z]", "A")


def test_newline_matched():
    assert glob_match("a*b", "a\nb")
    assert glob_match("a?b", "a\nb")


def test_pathological_fast():
    assert not glob_match("*a" * 20 + "b", "a" * 200)
