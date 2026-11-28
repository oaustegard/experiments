def _t(*ws):
    t = Trie()
    for w in ws:
        t.insert(w)
    return t

def test_spec_example():
    t = _t("car", "card", "care", "cat", "car")
    assert len(t) == 4
    assert t.count_prefix("car") == 3
    assert t.words_with_prefix("ca") == ["car", "card", "care", "cat"]
    assert t.contains("ca") is False
    assert t.remove("car") is True
    assert t.count_prefix("car") == 2

def test_empty_trie():
    t = Trie()
    assert len(t) == 0
    assert t.count_prefix("") == 0
    assert t.words_with_prefix("") == []
    assert t.contains("") is False
    assert t.remove("x") is False

def test_duplicates_ignored():
    t = _t("a", "a", "a")
    assert len(t) == 1
    assert t.count_prefix("a") == 1

def test_empty_word():
    t = _t("", "a")
    assert len(t) == 2
    assert t.contains("") is True
    assert t.count_prefix("") == 2
    assert t.words_with_prefix("") == ["", "a"]
    assert t.remove("") is True
    assert t.contains("") is False
    assert t.contains("a") is True
    assert len(t) == 1

def test_prefix_not_a_word():
    t = _t("apple")
    assert t.contains("app") is False
    assert t.count_prefix("app") == 1
    assert t.contains("apple") is True

def test_prefix_longer_than_word():
    t = _t("app")
    assert t.count_prefix("apple") == 0
    assert t.words_with_prefix("apple") == []

def test_missing_prefix():
    t = _t("dog", "dot")
    assert t.count_prefix("x") == 0
    assert t.count_prefix("dox") == 0

def test_case_sensitive():
    t = _t("Cat", "cat")
    assert t.count_prefix("c") == 1
    assert t.count_prefix("C") == 1
    assert t.words_with_prefix("") == ["Cat", "cat"]

def test_remove_missing_and_prefix_only():
    t = _t("card")
    assert t.remove("car") is False
    assert t.remove("cards") is False
    assert len(t) == 1
    assert t.count_prefix("car") == 1

def test_remove_keeps_extensions():
    t = _t("car", "card")
    assert t.remove("car") is True
    assert t.contains("car") is False
    assert t.contains("card") is True
    assert t.count_prefix("car") == 1
    assert len(t) == 1

def test_remove_extension_keeps_base():
    t = _t("car", "card")
    assert t.remove("card") is True
    assert t.contains("car") is True
    assert t.count_prefix("car") == 1
    assert t.words_with_prefix("c") == ["car"]

def test_remove_twice():
    t = _t("x")
    assert t.remove("x") is True
    assert t.remove("x") is False
    assert len(t) == 0
    assert t.count_prefix("x") == 0

def test_reinsert_after_remove():
    t = _t("tea", "ten")
    t.remove("tea")
    t.insert("tea")
    assert len(t) == 2
    assert t.count_prefix("te") == 2

def test_sorted_order_codepoints():
    t = _t("b", "B", "a", "ab", "aB", "_")
    assert t.words_with_prefix("") == ["B", "_", "a", "aB", "ab", "b"]

def test_unicode():
    t = _t("naïve", "naive", "nai")
    assert t.count_prefix("na") == 3
    assert t.words_with_prefix("nai") == ["nai", "naive"]
    assert t.contains("naïve") is True

def test_type_errors():
    t = Trie()
    for call in (lambda: t.insert(5), lambda: t.contains(None), lambda: t.count_prefix(1),
                 lambda: t.remove(b"a"), lambda: t.words_with_prefix(3)):
        try:
            call()
        except TypeError:
            continue
        assert False

def test_many_words():
    t = Trie()
    for i in range(3000):
        t.insert(str(i))
    assert len(t) == 3000
    assert t.count_prefix("1") == 1 + 10 + 100 + 1000
    assert t.count_prefix("29") == 1 + 10 + 100
