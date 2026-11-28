def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_empty():
    assert parse_ini("") == {}
    assert parse_ini("\n  \n\n") == {}


def test_top_level_keys():
    assert parse_ini("a=1\nb = two") == {"a": "1", "b": "two"}


def test_section():
    assert parse_ini("[s]\nk=v") == {"s": {"k": "v"}}


def test_comments():
    assert parse_ini("; c\n# c\n  ; indented\n[s]\n#x\nk=v") == {"s": {"k": "v"}}


def test_no_inline_comments():
    assert parse_ini("k = v ; not a comment") == {"k": "v ; not a comment"}
    assert parse_ini("k = v # x") == {"k": "v # x"}


def test_whitespace_stripped():
    assert parse_ini("  [ s ]  \n   k   =   v   ") == {"s": {"k": "v"}}


def test_nested_sections():
    assert parse_ini("[a.b.c]\nx=1") == {"a": {"b": {"c": {"x": "1"}}}}


def test_nested_part_whitespace():
    assert parse_ini("[a . b]\nx=1") == {"a": {"b": {"x": "1"}}}


def test_reopen_section_merges():
    t = "[a]\nx=1\n[b]\ny=2\n[a]\nz=3"
    assert parse_ini(t) == {"a": {"x": "1", "z": "3"}, "b": {"y": "2"}}


def test_parent_and_child_sections():
    t = "[db.primary]\nhost=h\n[db]\nuser=x"
    assert parse_ini(t) == {"db": {"primary": {"host": "h"}, "user": "x"}}


def test_keys_before_section_are_top_level():
    t = "x=1\n[s]\ny=2"
    assert parse_ini(t) == {"x": "1", "s": {"y": "2"}}


def test_value_with_equals():
    assert parse_ini("url = http://x/?a=b=c") == {"url": "http://x/?a=b=c"}


def test_empty_value():
    assert parse_ini("k=") == {"k": ""}
    assert parse_ini("k =   ") == {"k": ""}


def test_quoted_values():
    assert parse_ini('k = "  a b "') == {"k": "  a b "}
    assert parse_ini('k = ""') == {"k": ""}
    assert parse_ini('k = "x') == {"k": '"x'}
    assert parse_ini('k = "') == {"k": '"'}
    assert parse_ini("k = 'x'") == {"k": "'x'"}


def test_quote_stripped_once():
    assert parse_ini('k = ""x""') == {"k": '"x"'}


def test_duplicate_key_last_wins():
    assert parse_ini("k=1\nk=2") == {"k": "2"}


def test_crlf():
    assert parse_ini("[s]\r\nk=v\r\n") == {"s": {"k": "v"}}


def test_values_are_strings():
    assert parse_ini("n=5\nb=true") == {"n": "5", "b": "true"}


def test_unclosed_section():
    assert _raises(ValueError, parse_ini, "[abc\nk=v")


def test_empty_section_name():
    assert _raises(ValueError, parse_ini, "[]")
    assert _raises(ValueError, parse_ini, "[  ]")
    assert _raises(ValueError, parse_ini, "[a..b]")
    assert _raises(ValueError, parse_ini, "[.a]")
    assert _raises(ValueError, parse_ini, "[a.]")


def test_line_without_equals():
    assert _raises(ValueError, parse_ini, "justtext")
    assert _raises(ValueError, parse_ini, "[s]\nk")


def test_empty_key():
    assert _raises(ValueError, parse_ini, "=v")
    assert _raises(ValueError, parse_ini, "  = v")


def test_collision_string_then_section():
    assert _raises(ValueError, parse_ini, "a=1\n[a]\nx=2")
    assert _raises(ValueError, parse_ini, "[a]\nb=1\n[a.b.c]")


def test_collision_section_then_key():
    assert _raises(ValueError, parse_ini, "[a.b]\nx=1\n[a]\nb=2")
