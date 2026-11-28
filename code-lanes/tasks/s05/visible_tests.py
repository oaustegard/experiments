def raises(text):
    try:
        parse_ini(text)
    except ValueError:
        return True
    return False


def test_spec_example():
    text = """
name = demo
[db.primary]
host = "  localhost "
port=5432
; note
[db]
user = x
"""
    assert parse_ini(text) == {"name": "demo",
                               "db": {"primary": {"host": "  localhost ", "port": "5432"}, "user": "x"}}


def test_empty_and_comments():
    assert parse_ini("") == {}
    assert parse_ini("\n  \n; c\n# c\n   # indented\n") == {}


def test_top_level_keys_and_whitespace():
    assert parse_ini("  a  =  b  \nc=d") == {"a": "b", "c": "d"}


def test_value_split_on_first_equals():
    assert parse_ini("url = a=b=c") == {"url": "a=b=c"}
    assert parse_ini("k =") == {"k": ""}


def test_quotes():
    assert parse_ini('a = "x y"') == {"a": "x y"}
    assert parse_ini('a = ""') == {"a": ""}
    assert parse_ini('a = "') == {"a": '"'}
    assert parse_ini('a = "abc') == {"a": '"abc'}


def test_sections_nested_and_reopened():
    assert parse_ini("[a . b]\nx=1\n[ c ]\ny=2\n[a.b]\nz=3") == {
        "a": {"b": {"x": "1", "z": "3"}}, "c": {"y": "2"}}
    assert parse_ini("[a]\n[a.b]\nk=v") == {"a": {"b": {"k": "v"}}}


def test_duplicate_overwrites_and_no_inline_comments():
    assert parse_ini("a=1\na=2") == {"a": "2"}
    assert parse_ini("a = 1 ; not a comment") == {"a": "1 ; not a comment"}


def test_value_errors():
    assert raises("[abc")
    assert raises("[a]x")
    assert raises("[]")
    assert raises("[  ]")
    assert raises("[a..b]")
    assert raises("[a.]")
    assert raises("just text")
    assert raises("= value")
    assert raises("  =x")
    assert raises("a=1\n[a]")
    assert raises("a=1\n[a.b]")
    assert raises("[a.b]\nx=1\n[a]\nb=2")
