def raises(f, *a):
    try:
        f(*a)
    except ValueError:
        return True
    return False


def test_encode_examples():
    assert rle_encode("aaabcc") == "3a1b2c"
    assert rle_encode("11") == "2\\1"
    assert rle_encode("a\\") == "1a1\\\\"


def test_encode_misc():
    assert rle_encode("") == ""
    assert rle_encode("a") == "1a"
    assert rle_encode("x" * 12) == "12x"
    assert rle_encode("5") == "1\\5"
    assert rle_encode("\\\\\\") == "3\\\\"
    assert rle_encode("ab ") == "1a1b1 "


def test_decode_examples():
    assert rle_decode("12x") == "x" * 12
    assert rle_decode("3a") == "aaa"
    assert raises(rle_decode, "a")


def test_decode_misc():
    assert rle_decode("") == ""
    assert rle_decode("3a1b2c") == "aaabcc"
    assert rle_decode("2\\1") == "11"
    assert rle_decode("1a1\\\\") == "a\\"
    assert rle_decode("10\\7") == "7" * 10
    assert rle_decode("2\\a") == "aa"


def test_decode_missing_count():
    for bad in ["a", "3ab", "3a2b c", "abc", "\\1", "1ab"]:
        assert raises(rle_decode, bad), bad


def test_decode_bad_counts():
    for bad in ["0a", "01a", "00a", "3a0b", "1a05b"]:
        assert raises(rle_decode, bad), bad


def test_decode_truncated():
    for bad in ["3", "1a2", "2\\", "1a1\\", "12"]:
        assert raises(rle_decode, bad), bad


def test_roundtrip():
    for s in ["", "a", "aaa", "112233", "a1b2", "\\\\\\a", "9999999999", "hello  world", "x\\1\\1y",
              "0" * 15 + "z" * 3]:
        assert rle_decode(rle_encode(s)) == s, s
