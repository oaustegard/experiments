def test_example_three():
    assert split_path("usr/local/bin") == ["usr", "local", "bin"]

def test_example_two():
    assert split_path("a/b") == ["a", "b"]

def test_example_single():
    assert split_path("single") == ["single"]

def test_case_preserved():
    assert split_path("Usr/LOCAL") == ["Usr", "LOCAL"]

def test_dots_ordinary():
    assert split_path("a/../b/.") == ["a", "..", "b", "."]

def test_spaces_not_trimmed():
    assert split_path(" a / b ") == [" a ", " b "]

def test_returns_list():
    assert isinstance(split_path("a/b"), list)

def test_many_components():
    assert split_path("1/2/3/4/5/6") == ["1", "2", "3", "4", "5", "6"]
