def test_ordinary_1():
    assert top_words("the cat the dog the cat", 2) == [("the", 3), ("cat", 2)]

def test_ordinary_2():
    assert top_words("Go go GO stop", 1) == [("go", 3)]

def test_ordinary_3():
    assert top_words("", 3) == []

def test_ordinary_4():
    assert top_words("a a a b b c", 3) == [("a", 3), ("b", 2), ("c", 1)]

def test_ordinary_5():
    assert top_words("a a a b b c", 2) == [("a", 3), ("b", 2)]

def test_ordinary_6():
    assert top_words("x", 5) == [("x", 1)]

def test_ordinary_7():
    assert top_words("Hello, hello! HELLO?", 1) == [("hello", 3)]

def test_ordinary_8():
    assert top_words("one1two2two", 2) == [("two", 2), ("one", 1)]

def test_ordinary_9():
    assert top_words("!!! ... ???", 4) == []

def test_ordinary_10():
    assert top_words("b b b a a c", 1) == [("b", 3)]

def test_ordinary_11():
    assert top_words("dog dog dog cat cat bird", 3) == [("dog", 3), ("cat", 2), ("bird", 1)]

def test_ordinary_12():
    assert top_words("A a a", 1) == [("a", 3)]

def test_ordinary_13():
    assert top_words("fish\nfish\tfish pond", 2) == [("fish", 3), ("pond", 1)]

def test_rule_1():
    assert top_words("b a", 2) == [("a", 1), ("b", 1)]

def test_rule_2():
    assert top_words("zebra apple mango apple zebra mango", 3) == [("apple", 2), ("mango", 2), ("zebra", 2)]

def test_rule_3():
    assert top_words("x y z", 2) == [("x", 1), ("y", 1)]

def test_rule_4():
    assert top_words("pear pear fig kiwi date", 3) == [("pear", 2), ("date", 1), ("fig", 1)]

def test_rule_5():
    assert top_words("Beta alpha BETA Alpha gamma", 2) == [("alpha", 2), ("beta", 2)]
