def raises(*a):
    try:
        convert_case(*a)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert convert_case("getHTTPResponse", "snake") == "get_http_response"
    assert convert_case("XMLHttpRequest", "kebab") == "xml-http-request"
    assert convert_case("user_id-42 value", "camel") == "userId42Value"
    assert convert_case("base64Encode", "pascal") == "Base64Encode"


def test_all_styles_same_input():
    s = "hello_world foo"
    assert convert_case(s, "snake") == "hello_world_foo"
    assert convert_case(s, "kebab") == "hello-world-foo"
    assert convert_case(s, "camel") == "helloWorldFoo"
    assert convert_case(s, "pascal") == "HelloWorldFoo"


def test_empty_and_only_separators():
    for st in ("snake", "kebab", "camel", "pascal"):
        assert convert_case("", st) == ""
        assert convert_case("_-- ", st) == ""


def test_camel_from_pascal_and_upper():
    assert convert_case("FooBar", "camel") == "fooBar"
    assert convert_case("FooBar", "snake") == "foo_bar"
    assert convert_case("HTTP", "snake") == "http"
    assert convert_case("HTTP", "camel") == "http"
    assert convert_case("HTTP", "pascal") == "Http"


def test_acronym_boundaries():
    assert convert_case("parseHTMLString", "snake") == "parse_html_string"
    assert convert_case("ABc", "snake") == "a_bc"
    assert convert_case("aBC", "snake") == "a_bc"


def test_digits_attach_to_previous_word():
    assert convert_case("foo2bar", "snake") == "foo2bar"
    assert convert_case("foo2Bar", "snake") == "foo2_bar"
    assert convert_case("v2", "kebab") == "v2"
    assert convert_case("a_1", "snake") == "a_1"
    assert convert_case("a 12 b", "kebab") == "a-12-b"


def test_separators_dropped():
    assert convert_case("--a__b..c  d", "kebab") == "a-b-c-d"
    assert convert_case("a!b", "snake") == "a_b"


def test_invalid_style():
    for st in ["", "SNAKE", "Snake", "title", "upper", None, "snake "]:
        assert raises("abc", st), st
    assert raises("", "bogus")
