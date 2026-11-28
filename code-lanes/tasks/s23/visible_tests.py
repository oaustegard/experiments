def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def _make():
    t = Trie()
    for w in ["car", "card", "care", "cat", "car"]:
        t.insert(w)
    return t


def test_example():
    t = _make()
    assert len(t) == 4
    assert t.count_prefix("car") == 3
    assert t.words_with_prefix("ca") == ["car", "card", "care", "cat"]
    assert t.contains("ca") is False
    assert t.remove("car") is True
    assert t.count_prefix("car") == 2


def test_contains_exact_only():
    t = _make()
    assert t.contains("car") is True
    assert t.contains("cards") is False
    assert t.contains("dog") is False


def test_duplicate_insert_no_effect():
    t = Trie()
    t.insert("a")
    t.insert("a")
    assert len(t) == 1
    assert t.count_prefix("a") == 1


def test_empty_string_word_and_prefix():
    t = Trie()
    t.insert("")
    t.insert("x")
    assert len(t) == 2
    assert t.contains("")
    assert t.count_prefix("") == 2
    assert t.words_with_prefix("") == ["", "x"]


def test_remove_missing_returns_false():
    t = _make()
    assert t.remove("dog") is False
    assert t.remove("ca") is False
    assert len(t) == 4


def test_remove_keeps_longer_words():
    t = _make()
    t.remove("car")
    assert t.contains("car") is False
    assert t.contains("card") is True
    assert t.words_with_prefix("car") == ["card", "care"]
    assert len(t) == 3


def test_case_sensitive():
    t = Trie()
    t.insert("Car")
    assert t.contains("car") is False
    assert t.count_prefix("ca") == 0
    assert t.count_prefix("Ca") == 1


def test_words_sorted_by_code_point():
    t = Trie()
    for w in ["b", "B", "a", "ab"]:
        t.insert(w)
    assert t.words_with_prefix("") == ["B", "a", "ab", "b"]


def test_non_string_raises_typeerror():
    t = _make()
    assert _raises(TypeError, t.insert, 5)
    assert _raises(TypeError, t.contains, None)
    assert _raises(TypeError, t.count_prefix, 1)
    assert _raises(TypeError, t.remove, 3)
    assert _raises(TypeError, t.words_with_prefix, b"c")
