def test_spec_examples():
    assert check_brackets("f(a[1], {b: 2})") == -1
    assert check_brackets("(]") == 1
    assert check_brackets("x = '(' + \"[\"") == -1
    assert check_brackets("((a)") == 0
    assert check_brackets("a ) b") == 2


def test_balanced_nesting():
    assert check_brackets("") == -1
    assert check_brackets("hello world 123") == -1
    assert check_brackets("([{}])") == -1
    assert check_brackets("()[]{}") == -1
    assert check_brackets("{[()()]}") == -1


def test_mismatch_returns_closing_index():
    assert check_brackets("([)]") == 2
    assert check_brackets("{)") == 1
    assert check_brackets("ab(cd]") == 5


def test_unmatched_closing():
    assert check_brackets(")") == 0
    assert check_brackets("()]") == 2
    assert check_brackets("x}") == 1


def test_unclosed_returns_outermost_open():
    assert check_brackets("(") == 0
    assert check_brackets("a(b[c") == 1
    assert check_brackets("{[(") == 0
    assert check_brackets("()(") == 2
    assert check_brackets("(()") == 0


def test_strings_ignore_brackets():
    assert check_brackets("'(' ")  == -1
    assert check_brackets('"]" + "}"') == -1
    assert check_brackets("(\"(\")") == -1
    assert check_brackets("'\"' (") == 4


def test_escapes_in_strings():
    assert check_brackets('"a\\"(b"') == -1
    assert check_brackets("'it\\'s ('") == -1
    assert check_brackets('"a\\\\" )') == 6


def test_unterminated_string():
    assert check_brackets('ab"cd') == 2
    assert check_brackets("x '(") == 2
    assert check_brackets('"abc\\"') == 0
    assert check_brackets("( 'x") == 2


def test_backslash_outside_string_is_ordinary():
    assert check_brackets("\\(") == 1
    assert check_brackets("\\)") == 1


def test_early_mismatch_wins():
    assert check_brackets("(] 'abc") == 1
    assert check_brackets("( ] ") == 2
