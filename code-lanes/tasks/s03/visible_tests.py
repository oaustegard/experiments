def test_spec_examples():
    assert glob_match("*.py", "a/b/main.py") is True
    assert glob_match("file[0-9]?.txt", "file7x.txt") is True
    assert glob_match("[!a-c]*", "apple") is False
    assert glob_match("a\\*b", "a*b") is True


def test_star_and_question():
    assert glob_match("*", "") is True
    assert glob_match("*", "anything/at/all") is True
    assert glob_match("a*b", "ab") is True
    assert glob_match("a*b", "a/xyz/b") is True
    assert glob_match("a*b", "abc") is False
    assert glob_match("?", "") is False
    assert glob_match("?", "ab") is False
    assert glob_match("a?c", "abc") is True
    assert glob_match("a?c", "ac") is False


def test_whole_text_and_case():
    assert glob_match("abc", "abc") is True
    assert glob_match("abc", "abcd") is False
    assert glob_match("abc", "xabc") is False
    assert glob_match("abc", "ABC") is False
    assert glob_match("", "") is True
    assert glob_match("", "a") is False


def test_sets_and_ranges():
    assert glob_match("[abc]", "b") is True
    assert glob_match("[abc]", "d") is False
    assert glob_match("[a-c]x", "bx") is True
    assert glob_match("[a-c]x", "dx") is False
    assert glob_match("[c-a]", "b") is False
    assert glob_match("[-a]", "-") is True
    assert glob_match("[a-]", "-") is True
    assert glob_match("[a-]", "a") is True
    assert glob_match("[a-]", "b") is False


def test_negated_sets():
    assert glob_match("[!abc]", "d") is True
    assert glob_match("[!abc]", "a") is False
    assert glob_match("[!0-9]*", "x1") is True
    assert glob_match("[!0-9]*", "1x") is False


def test_bracket_first_char_member():
    assert glob_match("[]a]", "]") is True
    assert glob_match("[]a]", "a") is True
    assert glob_match("[]a]", "b") is False
    assert glob_match("[!]a]", "b") is True
    assert glob_match("[!]a]", "]") is False


def test_unclosed_bracket_is_literal():
    assert glob_match("[abc", "[abc") is True
    assert glob_match("[abc", "a") is False
    assert glob_match("a[", "a[") is True


def test_backslash_escapes():
    assert glob_match("\\?", "?") is True
    assert glob_match("\\?", "a") is False
    assert glob_match("\\[a]", "[a]") is True
    assert glob_match("\\\\", "\\") is True
    assert glob_match("a\\", "a\\") is True
    assert glob_match("[\\]", "\\") is True
