def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_basic():
    assert reindent("    a\n      b\n    c", 2) == "  a\n    b\n  c"


def test_zero_indent_dedents():
    assert reindent("    a\n    b", 0) == "a\nb"


def test_no_common_indent_to_remove():
    assert reindent("a\n  b", 0) == "a\n  b"
    assert reindent("a\n  b", 3) == "   a\n     b"


def test_empty():
    assert reindent("", 3) == ""
    assert reindent("", 0) == ""


def test_trailing_newline_preserved():
    assert reindent("  a\n  b\n", 1) == " a\n b\n"


def test_blank_lines_become_empty():
    assert reindent("  a\n\n  \n  b", 2) == "  a\n\n\n  b"
    assert reindent("  a\n \t \n  b", 0) == "a\n\nb"


def test_blank_lines_ignored_for_common_indent():
    assert reindent("      a\n \n      b", 0) == "a\n\nb"
    assert reindent("      a\n\n      b", 0) == "a\n\nb"


def test_only_blank_text():
    assert reindent("   \n\t\n", 4) == "\n\n"
    assert reindent("   ", 4) == ""
    assert reindent("\n\n", 2) == "\n\n"


def test_tabs_as_four_spaces():
    assert reindent("\tx\n\n  \n\t\ty\n", 0) == "x\n\n\n    y\n"


def test_mixed_tab_and_spaces():
    assert reindent("\ta\n    b", 0) == "a\nb"
    assert reindent("  \ta\n      b", 0) == "a\nb"  # 2 spaces + tab = 6


def test_inner_tabs_untouched():
    assert reindent("  a\tb\n  c", 0) == "a\tb\nc"


def test_trailing_spaces_kept():
    assert reindent("  a  \n  b", 0) == "a  \nb"


def test_single_line():
    assert reindent("      hi", 1) == " hi"
    assert reindent("hi", 0) == "hi"


def test_unequal_indent_difference_kept():
    assert reindent("  a\n      b\n    c", 0) == "a\n    b\n  c"


def test_n_large():
    assert reindent("a", 10) == " " * 10 + "a"


def test_invalid_n():
    assert _raises(ValueError, reindent, "a", -1)
    assert _raises(ValueError, reindent, "a", 1.5)
    assert _raises(ValueError, reindent, "a", "2")
    assert _raises(ValueError, reindent, "a", None)
    assert _raises(ValueError, reindent, "a", True)


def test_idempotent_with_same_n():
    t = "    a\n      b\n\n    c\n"
    once = reindent(t, 2)
    assert reindent(once, 2) == once


def test_leading_blank_line_then_text():
    assert reindent("\n    a\n    b", 0) == "\na\nb"


def test_crlf_not_special():
    # "\r" is not whitespace of the indent run; it stays part of the line body
    assert reindent("  a\r\n  b", 0) == "a\r\nb"


def test_many_lines():
    t = "\n".join("    line%d" % i for i in range(1000))
    r = reindent(t, 1).split("\n")
    assert len(r) == 1000 and r[999] == " line999"
