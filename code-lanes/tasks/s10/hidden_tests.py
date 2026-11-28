def test_empty():
    assert check_brackets("") == -1


def test_no_brackets():
    assert check_brackets("hello world") == -1


def test_balanced_simple():
    assert check_brackets("()") == -1
    assert check_brackets("([]{})") == -1
    assert check_brackets("f(a[1], {b: 2})") == -1


def test_mismatch_kind():
    assert check_brackets("(]") == 1
    assert check_brackets("([)]") == 2
    assert check_brackets("{[}") == 2


def test_closer_without_opener():
    assert check_brackets(")") == 0
    assert check_brackets("a ) b") == 2
    assert check_brackets("()]") == 2


def test_unclosed_returns_outermost():
    assert check_brackets("((a)") == 0
    assert check_brackets("a(b[c") == 1
    assert check_brackets("{ ( ") == 0


def test_unclosed_after_balanced_prefix():
    assert check_brackets("() (") == 3
    assert check_brackets("(a)[b") == 3


def test_mismatch_beats_unclosed():
    assert check_brackets("( ] ") == 2
    assert check_brackets("[ ( }") == 4


def test_strings_hide_brackets():
    assert check_brackets("x = '(' + \"[\"") == -1
    assert check_brackets("print(\"))\")") == -1
    assert check_brackets("'{'") == -1


def test_escaped_quote_in_string():
    assert check_brackets(r'f("a\"(")') == -1
    assert check_brackets(r"f('it\'s (')") == -1


def test_escaped_backslash_before_quote():
    assert check_brackets(r'"a\\"(') == 5
    assert check_brackets(r'"a\\")') == 5


def test_unterminated_string():
    assert check_brackets("f(\"abc") == 2
    assert check_brackets("'abc") == 0
    assert check_brackets("a 'b") == 2


def test_unterminated_string_beats_open_bracket():
    assert check_brackets("(\"x") == 1
    assert check_brackets("((( 'q") == 4


def test_backslash_at_end_in_string():
    assert check_brackets('"abc\\') == 0
    assert check_brackets('"abc\\"') == 0


def test_other_quote_kind_inside_string():
    assert check_brackets("\"it's (\"") == -1
    assert check_brackets("'say \"hi\" ['") == -1


def test_backslash_outside_string_ordinary():
    assert check_brackets("\\(") == 1
    assert check_brackets("(\\)") == -1


def test_adjacent_strings():
    assert check_brackets("''\"\"()") == -1
    assert check_brackets("'a''b'(") == 6


def test_deep_nesting():
    assert check_brackets("(" * 1000 + ")" * 1000) == -1
    assert check_brackets("(" * 1000 + ")" * 999) == 0


def test_mismatch_inside_after_string():
    assert check_brackets("('x'] ") == 4


def test_unicode_and_newlines():
    assert check_brackets("(\né\n]") == 4
    assert check_brackets("{\n}\n") == -1
