def test_basic():
    assert parse_query("a=1&b=2") == {"a": ["1"], "b": ["2"]}


def test_repeated_keys():
    r = parse_query("a=1&b=2&a=3&a=")
    assert r == {"a": ["1", "3", ""], "b": ["2"]}
    assert r["a"] == ["1", "3", ""]


def test_empty_and_question_only():
    assert parse_query("") == {}
    assert parse_query("?") == {}
    assert parse_query("&&&") == {}


def test_leading_question_mark_once():
    assert parse_query("?a=1") == {"a": ["1"]}
    assert parse_query("??a=1") == {"?a": ["1"]}


def test_no_equals():
    assert parse_query("flag") == {"flag": [""]}
    assert parse_query("a&b=1&a") == {"a": ["", ""], "b": ["1"]}


def test_empty_pairs_skipped():
    assert parse_query("a=1&&b=2&") == {"a": ["1"], "b": ["2"]}
    assert parse_query("&a=1") == {"a": ["1"]}


def test_empty_key():
    assert parse_query("=x") == {"": ["x"]}


def test_equals_in_value():
    assert parse_query("a=b=c") == {"a": ["b=c"]}
    assert parse_query("a==") == {"a": ["="]}


def test_plus_is_space():
    assert parse_query("q=hello+world") == {"q": ["hello world"]}
    assert parse_query("a+b=c+d") == {"a b": ["c d"]}


def test_percent_decoding():
    assert parse_query("a=%41%62") == {"a": ["Ab"]}
    assert parse_query("a=%3d%3D") == {"a": ["=="]}
    assert parse_query("%61=1") == {"a": ["1"]}


def test_percent_encoded_plus_and_amp():
    assert parse_query("a=1%2B1") == {"a": ["1+1"]}
    assert parse_query("a=x%26y") == {"a": ["x&y"]}
    assert parse_query("a=%20") == {"a": [" "]}


def test_utf8():
    assert parse_query("q=hello+w%C3%B6rld") == {"q": ["hello wörld"]}
    assert parse_query("%E2%82%AC=%E2%82%AC") == {"€": ["€"]}
    assert parse_query("a=%F0%9F%98%80") == {"a": ["\U0001F600"]}


def test_invalid_percent_literal():
    assert parse_query("x=100%") == {"x": ["100%"]}
    assert parse_query("y=%zz") == {"y": ["%zz"]}
    assert parse_query("z=%4") == {"z": ["%4"]}
    assert parse_query("w=%%41") == {"w": ["%A"]}


def test_invalid_utf8_replaced():
    assert parse_query("a=%FF") == {"a": ["�"]}


def test_literal_unicode_passthrough():
    assert parse_query("k=café") == {"k": ["café"]}


def test_order_of_values():
    r = parse_query("k=3&k=1&k=2")
    assert r["k"] == ["3", "1", "2"]


def test_equivalent_decoded_keys_merge():
    assert parse_query("a%20b=1&a+b=2") == {"a b": ["1", "2"]}


def test_return_types():
    r = parse_query("a=1")
    assert isinstance(r, dict) and isinstance(r["a"], list)


def test_many_pairs():
    qs = "&".join("k%d=v%d" % (i, i) for i in range(500))
    r = parse_query(qs)
    assert len(r) == 500 and r["k499"] == ["v499"]
