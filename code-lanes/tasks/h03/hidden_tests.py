def test_ordinary_1():
    assert split_path("usr/local/bin") == ["usr", "local", "bin"]

def test_ordinary_2():
    assert split_path("a/b") == ["a", "b"]

def test_ordinary_3():
    assert split_path("single") == ["single"]

def test_ordinary_4():
    assert split_path("x/y/z/w") == ["x", "y", "z", "w"]

def test_ordinary_5():
    assert split_path("dir/file.txt") == ["dir", "file.txt"]

def test_ordinary_6():
    assert split_path("a b/c d") == ["a b", "c d"]

def test_ordinary_7():
    assert split_path("a/../b") == ["a", "..", "b"]

def test_ordinary_8():
    assert split_path("./x") == [".", "x"]

def test_ordinary_9():
    assert split_path("A/b/C") == ["A", "b", "C"]

def test_ordinary_10():
    assert split_path(" a / b ") == [" a ", " b "]

def test_ordinary_11():
    assert split_path("one/two/three/four/five/six") == ["one", "two", "three", "four", "five", "six"]

def test_ordinary_12():
    assert split_path("a.b.c/d") == ["a.b.c", "d"]

def test_ordinary_13():
    assert split_path("1/2/3") == ["1", "2", "3"]

def test_ordinary_14():
    assert split_path("back\\slash/x") == ["back\\slash", "x"]

def test_ordinary_15():
    assert split_path("~/docs") == ["~", "docs"]

def test_rule_1():
    assert split_path("/a//b/") == ["a", "b"]

def test_rule_2():
    assert split_path("") == []

def test_rule_3():
    assert split_path("/") == []

def test_rule_4():
    assert split_path("a//b") == ["a", "b"]

def test_rule_5():
    assert split_path("a/b/") == ["a", "b"]

def test_rule_6():
    assert split_path("///x") == ["x"]

def test_rule_7():
    assert split_path("//") == []
