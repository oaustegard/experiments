def raises(*a):
    try:
        reindent(*a)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert reindent("    a\n      b\n    c", 2) == "  a\n    b\n  c"
    assert reindent("\tx\n\n  \n\t\ty\n", 0) == "x\n\n\n    y\n"
    assert raises("  hi", -1)
    assert reindent("", 3) == ""


def test_dedent_only():
    assert reindent("  a\n  b", 0) == "a\nb"
    assert reindent("a\n  b", 0) == "a\n  b"
    assert reindent("   a\n b\n    c", 0) == "  a\nb\n   c"


def test_indent_with_n():
    assert reindent("a\nb", 4) == "    a\n    b"
    assert reindent("  a\n    b", 1) == " a\n   b"


def test_blank_lines():
    assert reindent("a\n\nb", 2) == "  a\n\n  b"
    assert reindent("a\n   \t \nb", 2) == "  a\n\n  b"
    assert reindent("  \n\t", 3) == "\n"
    assert reindent("\n", 2) == "\n"
    assert reindent("  a\n\n    b", 1) == " a\n\n   b"


def test_trailing_newline_preserved():
    assert reindent("  a\n  b\n", 0) == "a\nb\n"
    assert reindent("  a\n\n\n", 1) == " a\n\n\n"


def test_tabs():
    assert reindent("\ta\n    b", 0) == "a\nb"
    assert reindent("\t\ta\n\tb", 0) == "    a\nb"
    assert reindent("  \ta", 0) == "a"
    assert reindent("\ta\tb", 0) == "a\tb"
    assert reindent("a\tb\n  c", 1) == " a\tb\n   c"


def test_trailing_spaces_kept():
    assert reindent("  a  \n  b ", 1) == " a  \n b "


def test_invalid_n():
    assert raises("a", -5)
    assert raises("a", 1.5)
    assert raises("a", "2")
    assert raises("a", None)
