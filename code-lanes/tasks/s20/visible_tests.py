def raises(exc, t, v):
    try:
        render_template(t, v)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_spec_examples():
    assert render_template("Hi {{ name }}!", {"name": "Ann"}) == "Hi Ann!"
    assert render_template("{{a.b}}+{{a.c}}", {"a": {"b": 1, "c": 2}}) == "1+2"
    assert render_template("\\{{x}} {{x}}", {"x": 5}) == "{{x}} 5"
    assert raises(KeyError, "{{ nope }}", {})


def test_no_tags_passthrough():
    assert render_template("", {}) == ""
    assert render_template("plain text", {}) == "plain text"
    assert render_template("a } b { c }}", {}) == "a } b { c }}"
    assert render_template("a\\b", {}) == "a\\b"


def test_whitespace_in_tags():
    v = {"x": "1"}
    assert render_template("{{x}}", v) == "1"
    assert render_template("{{ x }}", v) == "1"
    assert render_template("{{   x\t}}", v) == "1"


def test_values_use_str():
    v = {"a": 7, "b": 2.5, "c": True, "d": None, "e": ["x"]}
    assert render_template("{{a}} {{b}} {{c}} {{d}} {{e}}", v) == "7 2.5 True None ['x']"


def test_multiple_and_adjacent_tags():
    assert render_template("{{a}}{{b}}{{a}}", {"a": "x", "b": "y"}) == "xyx"
    assert render_template("[{{ a }}] ({{b}})", {"a": 1, "b": 2}) == "[1] (2)"


def test_dotted_lookup():
    v = {"a": {"b": {"c": "deep"}}, "user": {"name": "Bo"}}
    assert render_template("{{a.b.c}}", v) == "deep"
    assert render_template("{{ user.name }}", v) == "Bo"
    assert render_template("{{a.b}}", v) == str({"c": "deep"})


def test_escaping():
    assert render_template("\\{{x}}", {"x": 1}) == "{{x}}"
    assert render_template("\\\\{{x}}", {"x": 1}) == "\\{{x}}"
    assert render_template("\\{{ x", {}) == "{{ x"
    assert render_template("\\{{x}} and {{x}}", {"x": 9}) == "{{x}} and 9"
    assert render_template("\\{{", {}) == "{{"


def test_tag_ends_at_first_closing_braces():
    assert render_template("{{a}} }} {{a}}", {"a": 1}) == "1 }} 1"
    assert render_template("{{a}}}}", {"a": 1}) == "1}}"


def test_key_errors():
    assert raises(KeyError, "{{x}}", {"y": 1})
    assert raises(KeyError, "{{a.b}}", {"a": {}})
    assert raises(KeyError, "{{a.b}}", {})
    assert raises(KeyError, "{{a.b}}", {"a": 1})
    assert raises(KeyError, "{{a.b.c}}", {"a": {"b": "str"}})


def test_value_errors():
    v = {"a": 1, "b": 2, "": 3}
    for t in ["{{x", "{{", "ok {{ a", "{{}}", "{{  }}", "{{a b}}", "{{a-b}}", "{{1a}}", "{{a.}}",
              "{{.a}}", "{{a..b}}", "{{a.1}}", "{{ a } }}"]:
        assert raises(ValueError, t, v), t
