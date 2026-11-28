def test_ordinary_1():
    assert title_case("hello world") == "Hello World"

def test_ordinary_2():
    assert title_case("the QUICK brown fox") == "The Quick Brown Fox"

def test_ordinary_3():
    assert title_case("  two  spaces ") == "  Two  Spaces "

def test_ordinary_4():
    assert title_case("") == ""

def test_ordinary_5():
    assert title_case("a") == "A"

def test_ordinary_6():
    assert title_case("HELLO") == "Hello"

def test_ordinary_7():
    assert title_case("already Title Case") == "Already Title Case"

def test_ordinary_8():
    assert title_case("tab\tseparated") == "Tab\tSeparated"

def test_ordinary_9():
    assert title_case("line one\nline two") == "Line One\nLine Two"

def test_ordinary_10():
    assert title_case("   ") == "   "

def test_ordinary_11():
    assert title_case("x y z") == "X Y Z"

def test_ordinary_12():
    assert title_case("42 apples") == "42 Apples"

def test_ordinary_13():
    assert title_case("mIxEd cAsE wOrDs") == "Mixed Case Words"

def test_ordinary_14():
    assert title_case("one") == "One"

def test_ordinary_15():
    assert title_case("end ") == "End "

def test_ordinary_16():
    assert title_case("lots   of    gaps") == "Lots   Of    Gaps"

def test_rule_1():
    assert title_case("don't stop") == "Don't Stop"

def test_rule_2():
    assert title_case("well-known fact") == "Well-known Fact"

def test_rule_3():
    assert title_case("3rd place") == "3rd Place"

def test_rule_4():
    assert title_case("rock'n'roll") == "Rock'n'roll"

def test_rule_5():
    assert title_case("O'NEIL'S") == "O'neil's"

def test_rule_6():
    assert title_case("x1y 2z") == "X1y 2z"
