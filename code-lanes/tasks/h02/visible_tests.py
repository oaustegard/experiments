def test_example_basic():
    assert top_words("the cat the dog the cat", 2) == [("the", 3), ("cat", 2)]

def test_example_case():
    assert top_words("Go go GO stop", 1) == [("go", 3)]

def test_example_empty():
    assert top_words("", 3) == []

def test_fewer_than_n():
    assert top_words("a b a", 10) == [("a", 2), ("b", 1)]

def test_punctuation_separates():
    assert top_words("hi, hi! hi? yo", 1) == [("hi", 3)]

def test_digits_are_separators():
    assert top_words("ab1ab2ab", 1) == [("ab", 3)]

def test_lowercase_returned():
    assert top_words("Apple APPLE apple Pear", 2)[0] == ("apple", 3)

def test_most_frequent_first():
    assert top_words("x y y z z z", 3) == [("z", 3), ("y", 2), ("x", 1)]

def test_only_separators():
    assert top_words("123 !!! ...", 2) == []
