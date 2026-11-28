def test_spec_examples():
    assert normalize_path("/a//b/./c/../d/") == "/a/b/d"
    assert normalize_path("a/../../b") == "../b"
    assert normalize_path("") == "."
    assert normalize_path("//..") == "/"


def test_root_and_dot():
    assert normalize_path("/") == "/"
    assert normalize_path("///") == "/"
    assert normalize_path(".") == "."
    assert normalize_path("./") == "."
    assert normalize_path("./.") == "."


def test_absolute_basic():
    assert normalize_path("/a/b/c") == "/a/b/c"
    assert normalize_path("///a") == "/a"
    assert normalize_path("/a/b/") == "/a/b"
    assert normalize_path("/a/./b") == "/a/b"


def test_absolute_dotdot():
    assert normalize_path("/a/..") == "/"
    assert normalize_path("/..") == "/"
    assert normalize_path("/../a") == "/a"
    assert normalize_path("/a/../..") == "/"
    assert normalize_path("/a/b/../../c") == "/c"


def test_relative_basic():
    assert normalize_path("a/b/c") == "a/b/c"
    assert normalize_path("a//b/") == "a/b"
    assert normalize_path("./a/./b") == "a/b"
    assert normalize_path("a/./b/../c") == "a/c"


def test_relative_dotdot():
    assert normalize_path("..") == ".."
    assert normalize_path("../a") == "../a"
    assert normalize_path("../..") == "../.."
    assert normalize_path("a/..") == "."
    assert normalize_path("a/b/../../..") == ".."
    assert normalize_path("../a/../..") == "../.."
    assert normalize_path("a/../../..") == "../.."


def test_special_looking_names():
    assert normalize_path("/.../a") == "/.../a"
    assert normalize_path("...") == "..."
    assert normalize_path(".hidden/./x") == ".hidden/x"
    assert normalize_path("a/..b/../c") == "a/c"
    assert normalize_path("a/.../..") == "a"
