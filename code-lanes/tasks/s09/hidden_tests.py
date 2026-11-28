def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_camel_to_snake():
    assert convert_case("helloWorld", "snake") == "hello_world"
    assert convert_case("helloWorldFooBar", "snake") == "hello_world_foo_bar"


def test_acronym_in_middle():
    assert convert_case("getHTTPResponse", "snake") == "get_http_response"
    assert convert_case("parseHTTPResponse2Go", "snake") == "parse_http_response2_go"


def test_acronym_at_start():
    assert convert_case("XMLHttpRequest", "kebab") == "xml-http-request"
    assert convert_case("HTTPServer", "snake") == "http_server"


def test_acronym_at_end():
    assert convert_case("parseURL", "snake") == "parse_url"
    assert convert_case("userID", "kebab") == "user-id"


def test_all_caps_single_word():
    assert convert_case("ABC", "snake") == "abc"
    assert convert_case("HTTP", "pascal") == "Http"


def test_two_letter_acronym_then_word():
    assert convert_case("ABc", "snake") == "a_bc"


def test_snake_input():
    assert convert_case("already_snake_case", "snake") == "already_snake_case"
    assert convert_case("some_value", "camel") == "someValue"
    assert convert_case("some_value", "pascal") == "SomeValue"


def test_kebab_input():
    assert convert_case("my-var-name", "camel") == "myVarName"
    assert convert_case("my-var-name", "snake") == "my_var_name"


def test_spaces_and_mixed_separators():
    assert convert_case("  multiple   spaces--here_ ", "snake") == "multiple_spaces_here"
    assert convert_case("a.b/c", "kebab") == "a-b-c"


def test_digits_attach_before():
    assert convert_case("base64Encode", "pascal") == "Base64Encode"
    assert convert_case("base64Encode", "snake") == "base64_encode"
    assert convert_case("abc123def", "snake") == "abc123def"


def test_digit_then_upper_splits():
    assert convert_case("HTML5Parser", "snake") == "html5_parser"
    assert convert_case("version2Update", "kebab") == "version2-update"


def test_digit_start_after_separator():
    assert convert_case("user_id-42 value", "camel") == "userId42Value"
    assert convert_case("x_2fa", "pascal") == "X2fa"


def test_leading_digit_string():
    assert convert_case("2fast", "snake") == "2fast"
    assert convert_case("2Fast", "snake") == "2_fast"


def test_camel_output_first_word_lower():
    assert convert_case("HelloWorld", "camel") == "helloWorld"
    assert convert_case("HTTPServer", "camel") == "httpServer"


def test_pascal_output_lowercases_rest():
    assert convert_case("get_HTTP_response", "pascal") == "GetHttpResponse"


def test_ios_case():
    assert convert_case("iOS", "snake") == "i_os"


def test_empty_and_only_separators():
    assert convert_case("", "snake") == ""
    assert convert_case("___", "camel") == ""
    assert convert_case("--- ", "pascal") == ""
    assert convert_case("", "kebab") == ""


def test_single_char():
    assert convert_case("a", "pascal") == "A"
    assert convert_case("A", "snake") == "a"


def test_non_ascii_is_separator():
    assert convert_case("caféBar", "snake") == "caf_bar"
    assert convert_case("aéb", "snake") == "a_b"


def test_invalid_style():
    assert _raises(ValueError, convert_case, "abc", "screaming")
    assert _raises(ValueError, convert_case, "abc", "Snake")
    assert _raises(ValueError, convert_case, "", "nope")


def test_idempotent_snake():
    for s in ["getHTTPResponse", "x_y", "A1B2c3"]:
        once = convert_case(s, "snake")
        assert convert_case(once, "snake") == once


def test_mixed_digits_caps():
    assert convert_case("A1B2c3", "snake") == "a1_b2c3"
