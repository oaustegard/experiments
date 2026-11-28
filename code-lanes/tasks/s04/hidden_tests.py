def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_encode_basic():
    assert rle_encode("aaabcc") == "3a1b2c"
    assert rle_encode("abc") == "1a1b1c"
    assert rle_encode("zzzzzzzzzzzz") == "12z"


def test_encode_empty():
    assert rle_encode("") == ""


def test_encode_digits_escaped():
    assert rle_encode("11") == "2\\1"
    assert rle_encode("1") == "1\\1"
    assert rle_encode("a0b") == "1a1\\01b"


def test_encode_backslash_escaped():
    assert rle_encode("a\\") == "1a1\\\\"
    assert rle_encode("\\\\\\") == "3\\\\"


def test_encode_spaces_and_symbols():
    assert rle_encode("  ") == "2 "
    assert rle_encode("a-b") == "1a1-1b"


def test_encode_long_run():
    assert rle_encode("x" * 1000) == "1000x"


def test_encode_unicode():
    assert rle_encode("ééé") == "3é"
    assert rle_encode("²") == "1²"  # superscript two is not an ASCII digit


def test_decode_basic():
    assert rle_decode("3a") == "aaa"
    assert rle_decode("12x") == "x" * 12
    assert rle_decode("1a1b1c") == "abc"


def test_decode_empty():
    assert rle_decode("") == ""


def test_decode_escaped():
    assert rle_decode("2\\1") == "11"
    assert rle_decode("3\\\\") == "\\\\\\"
    assert rle_decode("1a1\\\\") == "a\\"


def test_decode_escape_any_char():
    assert rle_decode("2\\a") == "aa"
    assert rle_decode("1\\ ") == " "


def test_decode_multi_digit_count_then_digit_char():
    assert rle_decode("10\\5") == "5" * 10


def test_roundtrip():
    samples = ["", "a", "aa", "1", "\\", "11\\\\22", "a1a1a1", "000999", "\\\\\\1", "hello world",
               "x" * 50 + "7" * 30, "éé²"]
    for s in samples:
        assert rle_decode(rle_encode(s)) == s, s


def test_decode_missing_count():
    assert _raises(ValueError, rle_decode, "a")
    assert _raises(ValueError, rle_decode, "3ab")
    assert _raises(ValueError, rle_decode, "\\1")


def test_decode_zero_count():
    assert _raises(ValueError, rle_decode, "0a")
    assert _raises(ValueError, rle_decode, "00a")


def test_decode_leading_zero_count():
    assert _raises(ValueError, rle_decode, "01a")
    assert _raises(ValueError, rle_decode, "2a05b")


def test_decode_trailing_count():
    assert _raises(ValueError, rle_decode, "3")
    assert _raises(ValueError, rle_decode, "2a3")


def test_decode_dangling_backslash():
    assert _raises(ValueError, rle_decode, "3\\")
    assert _raises(ValueError, rle_decode, "1a2\\")


def test_decode_count_ten_zero_ok():
    assert rle_decode("10a") == "a" * 10
    assert rle_decode("100a") == "a" * 100
