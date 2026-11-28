def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_empty_and_whitespace():
    assert tokenize("") == []
    assert tokenize("  \n\t ") == []


def test_numbers():
    assert tokenize("3") == [("NUM", "3")]
    assert tokenize("3.14") == [("NUM", "3.14")]
    assert tokenize("007") == [("NUM", "007")]
    assert tokenize("1 2") == [("NUM", "1"), ("NUM", "2")]


def test_number_then_ident():
    assert tokenize("3abc") == [("NUM", "3"), ("IDENT", "abc")]
    assert tokenize("2x") == [("NUM", "2"), ("IDENT", "x")]


def test_identifiers():
    assert tokenize("foo _bar x1 A_b2") == [("IDENT", "foo"), ("IDENT", "_bar"), ("IDENT", "x1"),
                                            ("IDENT", "A_b2")]


def test_ident_not_starting_with_digit():
    assert tokenize("a1b2") == [("IDENT", "a1b2")]


def test_single_char_ops():
    assert tokenize("+ - * / < > = ! ( ) , ;") == [("OP", c) for c in "+-*/<>=!(),;"]


def test_two_char_ops():
    assert tokenize("== != <= >= && ||") == [("OP", o) for o in ["==", "!=", "<=", ">=", "&&", "||"]]


def test_longest_match():
    assert tokenize("a === b") == [("IDENT", "a"), ("OP", "=="), ("OP", "="), ("IDENT", "b")]
    assert tokenize("<=>") == [("OP", "<="), ("OP", ">")]
    assert tokenize("!==") == [("OP", "!="), ("OP", "=")]
    assert tokenize("!!") == [("OP", "!"), ("OP", "!")]
    assert tokenize("<>") == [("OP", "<"), ("OP", ">")]


def test_ops_without_spaces():
    assert tokenize("a<=b&&c!=d") == [("IDENT", "a"), ("OP", "<="), ("IDENT", "b"), ("OP", "&&"),
                                      ("IDENT", "c"), ("OP", "!="), ("IDENT", "d")]
    assert tokenize("f(1,2);") == [("IDENT", "f"), ("OP", "("), ("NUM", "1"), ("OP", ","),
                                   ("NUM", "2"), ("OP", ")"), ("OP", ";")]


def test_minus_is_always_op():
    assert tokenize("-5") == [("OP", "-"), ("NUM", "5")]
    assert tokenize("3-2") == [("NUM", "3"), ("OP", "-"), ("NUM", "2")]


def test_strings():
    assert tokenize('"hello"') == [("STR", "hello")]
    assert tokenize('""') == [("STR", "")]
    assert tokenize('"a b  c"') == [("STR", "a b  c")]


def test_string_escapes():
    assert tokenize(r'"a\"b"') == [("STR", 'a"b')]
    assert tokenize(r'"a\\b"') == [("STR", "a\\b")]
    assert tokenize(r'"\\"') == [("STR", "\\")]
    assert tokenize(r'"\\\""') == [("STR", '\\"')]


def test_string_contents_not_tokenized():
    assert tokenize('"a # b == 3"') == [("STR", "a # b == 3")]


def test_string_with_newline():
    assert tokenize('"a\nb"') == [("STR", "a\nb")]


def test_comments():
    assert tokenize("a # comment\nb") == [("IDENT", "a"), ("IDENT", "b")]
    assert tokenize("# only comment") == []
    assert tokenize("x #c1\n#c2\ny") == [("IDENT", "x"), ("IDENT", "y")]


def test_hash_in_comment_with_quote():
    assert tokenize('a # "unterminated\nb') == [("IDENT", "a"), ("IDENT", "b")]


def test_spec_example():
    assert tokenize('x1 <= 3.5 # hi\nprint("a\\"b")') == [
        ("IDENT", "x1"), ("OP", "<="), ("NUM", "3.5"),
        ("IDENT", "print"), ("OP", "("), ("STR", 'a"b'), ("OP", ")")]


def test_unterminated_string():
    assert _raises(ValueError, tokenize, '"abc')
    assert _raises(ValueError, tokenize, '"')
    assert _raises(ValueError, tokenize, '"abc\\"')


def test_bad_escape():
    assert _raises(ValueError, tokenize, r'"a\nb"')
    assert _raises(ValueError, tokenize, '"a\\')
    assert _raises(ValueError, tokenize, r'"\t"')


def test_lone_ampersand_pipe():
    assert _raises(ValueError, tokenize, "a & b")
    assert _raises(ValueError, tokenize, "a | b")
    assert _raises(ValueError, tokenize, "a &")


def test_unknown_chars():
    assert _raises(ValueError, tokenize, "a @ b")
    assert _raises(ValueError, tokenize, "$x")
    assert _raises(ValueError, tokenize, "a ? b")
    assert _raises(ValueError, tokenize, "{")
    assert _raises(ValueError, tokenize, "'x'")
    assert _raises(ValueError, tokenize, "café")


def test_dot_cases():
    assert _raises(ValueError, tokenize, ".5")
    assert _raises(ValueError, tokenize, "1.")
    assert _raises(ValueError, tokenize, "a.b")
    assert _raises(ValueError, tokenize, "1.2.3")


def test_returns_tuples_in_list():
    r = tokenize("a")
    assert isinstance(r, list) and isinstance(r[0], tuple) and len(r[0]) == 2


def test_larger_program():
    src = "let total = 0; # init\nwhile (i < 10) { }" 
    assert _raises(ValueError, tokenize, src)  # braces are not part of the language
    src2 = "total = total + price * 2;\nif (a >= 1 && b) print(\"ok\");"
    toks = tokenize(src2)
    assert toks[0] == ("IDENT", "total") and toks[-1] == ("OP", ";")
    assert ("OP", ">=") in toks and ("OP", "&&") in toks and ("STR", "ok") in toks
