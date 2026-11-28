def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_plain_text():
    assert render_template("hello", {}) == "hello"
    assert render_template("", {"a": 1}) == ""


def test_simple():
    assert render_template("Hi {{name}}!", {"name": "Ann"}) == "Hi Ann!"


def test_whitespace_in_tag():
    assert render_template("Hi {{ name }}!", {"name": "Ann"}) == "Hi Ann!"
    assert render_template("{{\tname\n}}", {"name": "x"}) == "x"


def test_multiple_and_repeated():
    assert render_template("{{a}}{{b}}{{a}}", {"a": "1", "b": "2"}) == "121"


def test_dotted():
    assert render_template("{{a.b}}+{{a.c}}", {"a": {"b": 1, "c": 2}}) == "1+2"
    assert render_template("{{a.b.c}}", {"a": {"b": {"c": "deep"}}}) == "deep"


def test_str_conversion():
    assert render_template("{{n}} {{f}} {{b}} {{z}}", {"n": 5, "f": 2.5, "b": True, "z": None}) == \
        "5 2.5 True None"
    assert render_template("{{l}}", {"l": [1, 2]}) == "[1, 2]"


def test_value_not_rescanned():
    assert render_template("{{a}}", {"a": "{{b}}", "b": "X"}) == "{{b}}"
    assert render_template("{{a}}", {"a": "\\{{"}) == "\\{{"


def test_escape_basic():
    assert render_template("\\{{x}} {{x}}", {"x": 5}) == "{{x}} 5"


def test_escape_no_lookup():
    assert render_template("\\{{missing}}", {}) == "{{missing}}"


def test_escape_unclosed_ok():
    assert render_template("\\{{ never closed", {}) == "{{ never closed"


def test_escaped_then_closing_braces_literal():
    assert render_template("\\{{x}}}}", {}) == "{{x}}}}"


def test_double_backslash():
    assert render_template("\\\\{{x}}", {"x": 5}) == "\\{{x}}"
    assert render_template("\\\\\\{{x}}", {"x": 5}) == "\\\\{{x}}"


def test_backslash_elsewhere_literal():
    assert render_template("a\\b {{x}} \\", {"x": 1}) == "a\\b 1 \\"
    assert render_template("\\n{{x}}", {"x": 1}) == "\\n1"
    assert render_template("\\{x}", {}) == "\\{x}"


def test_stray_braces_literal():
    assert render_template("{ {x} } }} {", {}) == "{ {x} } }} {"
    assert render_template("}}", {}) == "}}"
    assert render_template("a}b{c", {}) == "a}b{c"


def test_adjacent_tags_and_text():
    assert render_template("[{{a}}]({{b}})", {"a": "t", "b": "u"}) == "[t](u)"


def test_tag_ends_at_first_closing():
    assert render_template("{{a}}}}", {"a": 1}) == "1}}"


def test_missing_key():
    assert _raises(KeyError, render_template, "{{ nope }}", {})
    assert _raises(KeyError, render_template, "{{a.b}}", {"a": {}})
    assert _raises(KeyError, render_template, "{{a.b}}", {})


def test_dotted_into_non_dict():
    assert _raises(KeyError, render_template, "{{a.b}}", {"a": "str"})
    assert _raises(KeyError, render_template, "{{a.b}}", {"a": [1]})


def test_none_value_present_not_missing():
    assert render_template("{{a}}", {"a": None}) == "None"


def test_unclosed():
    assert _raises(ValueError, render_template, "Hello {{name", {"name": "x"})
    assert _raises(ValueError, render_template, "{{", {})
    assert _raises(ValueError, render_template, "{{a} }", {"a": 1})


def test_invalid_names():
    assert _raises(ValueError, render_template, "{{}}", {})
    assert _raises(ValueError, render_template, "{{   }}", {})
    assert _raises(ValueError, render_template, "{{a b}}", {"a": 1})
    assert _raises(ValueError, render_template, "{{1a}}", {"1a": 1})
    assert _raises(ValueError, render_template, "{{a-b}}", {"a-b": 1})
    assert _raises(ValueError, render_template, "{{a..b}}", {"a": {}})
    assert _raises(ValueError, render_template, "{{.a}}", {})
    assert _raises(ValueError, render_template, "{{a.}}", {})


def test_triple_brace_invalid():
    assert _raises(ValueError, render_template, "{{{x}}}", {"x": 1})


def test_underscore_names():
    assert render_template("{{_a1.b_2}}", {"_a1": {"b_2": "ok"}}) == "ok"


def test_case_sensitive():
    assert _raises(KeyError, render_template, "{{Name}}", {"name": "x"})


def test_multiline():
    assert render_template("a\n{{x}}\nb", {"x": "m"}) == "a\nm\nb"
