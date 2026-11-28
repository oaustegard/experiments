def test_example_simple():
    assert title_case("hello world") == "Hello World"

def test_example_mixed_case():
    assert title_case("the QUICK brown fox") == "The Quick Brown Fox"

def test_example_spaces():
    assert title_case("  two  spaces ") == "  Two  Spaces "

def test_single_word():
    assert title_case("python") == "Python"

def test_all_caps():
    assert title_case("HELLO") == "Hello"

def test_empty():
    assert title_case("") == ""

def test_tabs_and_newlines_kept():
    assert title_case("a\tb\nc") == "A\tB\nC"

def test_trailing_newline():
    assert title_case("foo bar\n") == "Foo Bar\n"

def test_single_letter_words():
    assert title_case("a b c") == "A B C"
