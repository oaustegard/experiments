def test_spec_examples():
    assert parse_query("a=1&b=2&a=3") == {"a": ["1", "3"], "b": ["2"]}
    assert parse_query("?q=hello+w%C3%B6rld&flag") == {"q": ["hello wörld"], "flag": [""]}
    assert parse_query("x=100%&y=%zz") == {"x": ["100%"], "y": ["%zz"]}
    assert parse_query("") == {}


def test_leading_question_mark():
    assert parse_query("?") == {}
    assert parse_query("?a=1") == {"a": ["1"]}
    assert parse_query("??a=1") == {"?a": ["1"]}


def test_empty_pairs_skipped():
    assert parse_query("&&a=1&&b=2&") == {"a": ["1"], "b": ["2"]}
    assert parse_query("&") == {}


def test_first_equals_split():
    assert parse_query("a=b=c") == {"a": ["b=c"]}
    assert parse_query("a=") == {"a": [""]}
    assert parse_query("flag") == {"flag": [""]}


def test_empty_key():
    assert parse_query("=x") == {"": ["x"]}


def test_plus_and_percent_decoding():
    assert parse_query("a+b=c+d") == {"a b": ["c d"]}
    assert parse_query("k=%41%4a%4A") == {"k": ["AJJ"]}
    assert parse_query("k=%2B") == {"k": ["+"]}
    assert parse_query("k=%2B+") == {"k": ["+ "]}
    assert parse_query("%6B=v") == {"k": ["v"]}


def test_utf8_decoding():
    assert parse_query("k=%E2%82%AC") == {"k": ["€"]}
    assert parse_query("k=%FF") == {"k": ["�"]}


def test_literal_percent_kept():
    assert parse_query("k=%") == {"k": ["%"]}
    assert parse_query("k=%4") == {"k": ["%4"]}
    assert parse_query("k=%g1") == {"k": ["%g1"]}


def test_repeated_keys_order():
    assert parse_query("a=3&a=1&a=2&a") == {"a": ["3", "1", "2", ""]}
