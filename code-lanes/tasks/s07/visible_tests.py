def raises(*a):
    try:
        wrap_text(*a)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert wrap_text("the quick brown fox", 10) == ["the quick", "brown fox"]
    assert wrap_text("ab abcdefghij x", 4) == ["ab", "abcd", "efgh", "ij x"]
    assert wrap_text("   ", 5) == []
    assert raises("hi", 0)


def test_no_words():
    assert wrap_text("", 3) == []
    assert wrap_text("\n\t ", 3) == []


def test_exact_fit():
    assert wrap_text("abc def", 7) == ["abc def"]
    assert wrap_text("abc def", 6) == ["abc", "def"]


def test_whitespace_collapse():
    assert wrap_text("  a \n\n b\t\tc  ", 10) == ["a b c"]
    assert wrap_text("a\nb", 1) == ["a", "b"]


def test_greedy():
    assert wrap_text("aa bb cc dd", 5) == ["aa bb", "cc dd"]
    assert wrap_text("a bb ccc dddd", 6) == ["a bb", "ccc", "dddd"]


def test_long_word_exact_multiple():
    assert wrap_text("abcdef", 3) == ["abc", "def"]
    assert wrap_text("abcdefg", 3) == ["abc", "def", "g"]


def test_long_word_remainder_joined_by_later_words():
    assert wrap_text("abcdefg h", 3) == ["abc", "def", "g h"]
    assert wrap_text("x abcdefghij", 4) == ["x", "abcd", "efgh", "ij"]


def test_width_one():
    assert wrap_text("ab c", 1) == ["a", "b", "c"]


def test_invalid_width():
    assert raises("a b", -2)
    assert raises("a b", 1.5)
    assert raises("a b", "3")
    assert raises("a b", None)
