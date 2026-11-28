def raises(src):
    try:
        tokenize(src)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert tokenize('x1 <= 3.5 # hi\nprint("a\\"b")') == [
        ("IDENT", "x1"), ("OP", "<="), ("NUM", "3.5"),
        ("IDENT", "print"), ("OP", "("), ("STR", 'a"b'), ("OP", ")")]
    assert tokenize("a === b") == [("IDENT", "a"), ("OP", "=="), ("OP", "="), ("IDENT", "b")]
    assert raises("a & b")


def test_empty_whitespace_comments():
    assert tokenize("") == []
    assert tokenize("  \n\t ") == []
    assert tokenize("# only a comment") == []
    assert tokenize("a # c\n b") == [("IDENT", "a"), ("IDENT", "b")]


def test_numbers():
    assert tokenize("3 3.14 0 10.0") == [("NUM", "3"), ("NUM", "3.14"), ("NUM", "0"), ("NUM", "10.0")]
    assert tokenize("3abc") == [("NUM", "3"), ("IDENT", "abc")]
    assert tokenize("12+4") == [("NUM", "12"), ("OP", "+"), ("NUM", "4")]


def test_identifiers():
    assert tokenize("foo _bar baz_9 _") == [
        ("IDENT", "foo"), ("IDENT", "_bar"), ("IDENT", "baz_9"), ("IDENT", "_")]
    assert tokenize("a1b2") == [("IDENT", "a1b2")]


def test_strings():
    assert tokenize('"hello world"') == [("STR", "hello world")]
    assert tokenize('""') == [("STR", "")]
    assert tokenize('"a\\\\b"') == [("STR", "a\\b")]
    assert tokenize('"a\nb"') == [("STR", "a\nb")]
    assert tokenize('"# not a comment"') == [("STR", "# not a comment")]
    assert tokenize('"x" "y"') == [("STR", "x"), ("STR", "y")]


def test_operators():
    assert tokenize("== != <= >= && ||") == [("OP", o) for o in ["==", "!=", "<=", ">=", "&&", "||"]]
    assert tokenize("+ - * / < > = ! ( ) , ;") == [("OP", o) for o in "+-*/<>=!(),;"]
    assert tokenize("a!=b") == [("IDENT", "a"), ("OP", "!="), ("IDENT", "b")]
    assert tokenize("<<") == [("OP", "<"), ("OP", "<")]
    assert tokenize("!==") == [("OP", "!="), ("OP", "=")]
    assert tokenize("a&&b||c") == [("IDENT", "a"), ("OP", "&&"), ("IDENT", "b"), ("OP", "||"), ("IDENT", "c")]


def test_errors():
    for bad in ['"abc', '"abc\\"', '"a\\nb"', '"a\\qb"', "a & b", "a | b", "&", "|", ".5", "a.b", "1.",
                "@", "$x", "a ? b", "{", "[", "xé", "~"]:
        assert raises(bad), bad
