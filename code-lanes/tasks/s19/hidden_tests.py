def test_empty():
    assert normalize_path("") == "."


def test_dot():
    assert normalize_path(".") == "."
    assert normalize_path("./") == "."
    assert normalize_path("././.") == "."


def test_root():
    assert normalize_path("/") == "/"
    assert normalize_path("//") == "/"
    assert normalize_path("///") == "/"


def test_simple():
    assert normalize_path("a/b/c") == "a/b/c"
    assert normalize_path("/a/b/c") == "/a/b/c"


def test_double_slash():
    assert normalize_path("/a//b///c") == "/a/b/c"
    assert normalize_path("a//b") == "a/b"


def test_trailing_slash():
    assert normalize_path("/a/b/") == "/a/b"
    assert normalize_path("a/b/") == "a/b"
    assert normalize_path("a/b//") == "a/b"


def test_dot_segments():
    assert normalize_path("/a/./b") == "/a/b"
    assert normalize_path("./a") == "a"
    assert normalize_path("a/.") == "a"


def test_dotdot_inside():
    assert normalize_path("/a/b/../c") == "/a/c"
    assert normalize_path("a/b/../c") == "a/c"
    assert normalize_path("/a/b/c/../../d") == "/a/d"


def test_spec_example():
    assert normalize_path("/a//b/./c/../d/") == "/a/b/d"


def test_dotdot_to_empty_absolute():
    assert normalize_path("/a/..") == "/"
    assert normalize_path("/a/b/../..") == "/"


def test_dotdot_to_empty_relative():
    assert normalize_path("a/..") == "."
    assert normalize_path("a/b/../..") == "."
    assert normalize_path("./a/..") == "."


def test_dotdot_above_root_dropped():
    assert normalize_path("/..") == "/"
    assert normalize_path("/../a") == "/a"
    assert normalize_path("/a/../../b") == "/b"
    assert normalize_path("//..") == "/"
    assert normalize_path("/../../..") == "/"


def test_dotdot_relative_kept():
    assert normalize_path("..") == ".."
    assert normalize_path("../a") == "../a"
    assert normalize_path("../..") == "../.."
    assert normalize_path("../../a/b") == "../../a/b"


def test_dotdot_mixed_relative():
    assert normalize_path("a/../../b") == "../b"
    assert normalize_path("a/../..") == ".."
    assert normalize_path("a/b/../../../c") == "../c"
    assert normalize_path("../a/..") == ".."
    assert normalize_path("../a/../b") == "../b"


def test_dotdot_does_not_pop_dotdot():
    assert normalize_path("../../..") == "../../.."
    assert normalize_path("../..//a/..") == "../.."


def test_leading_multiple_slashes_one_root():
    assert normalize_path("//a/b") == "/a/b"
    assert normalize_path("////a") == "/a"


def test_dot_like_names_are_ordinary():
    assert normalize_path("a/.../b") == "a/.../b"
    assert normalize_path("/.hidden/./x") == "/.hidden/x"
    assert normalize_path("a/..b/c") == "a/..b/c"
    assert normalize_path("a/b../c") == "a/b../c"
    assert normalize_path("/.../..") == "/"


def test_idempotent():
    for p in ["/a//b/./c/../d/", "a/../../b", "", "//..", "../x/./y/", "/"]:
        once = normalize_path(p)
        assert normalize_path(once) == once


def test_spaces_and_unicode_names():
    assert normalize_path("/my dir/./café/../x") == "/my dir/x"
    assert normalize_path(" ") == " "


def test_backslash_not_separator():
    assert normalize_path("a\\b/../c") == "c"


def test_long_path():
    p = "/".join(["d"] * 1000) + "/" + "/".join([".."] * 1000)
    assert normalize_path("/" + p) == "/"
    assert normalize_path(p) == "."
