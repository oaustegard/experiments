def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_basic():
    assert wrap_text("the quick brown fox", 10) == ["the quick", "brown fox"]


def test_exact_fit():
    assert wrap_text("aa bb", 5) == ["aa bb"]
    assert wrap_text("aa bbb", 6) == ["aa bbb"]
    assert wrap_text("aa bbb", 5) == ["aa", "bbb"]


def test_one_over():
    assert wrap_text("aa bbbb", 6) == ["aa", "bbbb"]


def test_empty_and_blank():
    assert wrap_text("", 5) == []
    assert wrap_text("   \n\t ", 5) == []


def test_whitespace_collapsed():
    assert wrap_text("  a   b\n\nc\td  ", 80) == ["a b c d"]


def test_single_word():
    assert wrap_text("hello", 5) == ["hello"]
    assert wrap_text("hello", 10) == ["hello"]


def test_long_word_split():
    assert wrap_text("abcdefgh", 3) == ["abc", "def", "gh"]


def test_long_word_exact_multiple():
    assert wrap_text("abcdef", 3) == ["abc", "def"]


def test_long_word_after_text_closes_line():
    assert wrap_text("ab abcdefghij x", 4) == ["ab", "abcd", "efgh", "ij x"]


def test_remainder_joined_by_later_words():
    assert wrap_text("abcde f", 4) == ["abcd", "e f"]
    assert wrap_text("abcde fgh", 4) == ["abcd", "e", "fgh"]


def test_two_long_words():
    assert wrap_text("abcde fghij", 3) == ["abc", "de", "fgh", "ij"]


def test_width_one():
    assert wrap_text("a bc d", 1) == ["a", "b", "c", "d"]


def test_width_large():
    assert wrap_text("a b c", 1000) == ["a b c"]


def test_line_limit_respected():
    text = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor"
    for w in range(1, 30):
        for line in wrap_text(text, w):
            assert 0 < len(line) <= w
        assert " ".join(wrap_text(text, w)).replace(" ", "") == text.replace(" ", "")


def test_no_leading_trailing_spaces():
    for line in wrap_text("  one two  three four five six  ", 7):
        assert line == line.strip()


def test_invalid_width():
    assert _raises(ValueError, wrap_text, "hi", 0)
    assert _raises(ValueError, wrap_text, "hi", -3)
    assert _raises(ValueError, wrap_text, "hi", 2.5)
    assert _raises(ValueError, wrap_text, "hi", "5")


def test_invalid_width_even_for_empty_text():
    assert _raises(ValueError, wrap_text, "", 0)


def test_unicode_whitespace_split():
    assert wrap_text("a b", 5) == ["a b"]


def test_many_words():
    t = " ".join(["word"] * 2000)
    lines = wrap_text(t, 49)
    assert len(lines) == 2000 // 10
    assert all(l == " ".join(["word"] * 10) for l in lines)
