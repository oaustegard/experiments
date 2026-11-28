def raises(f, *a):
    try:
        f(*a)
    except ValueError:
        return True
    return False


def test_format_examples():
    assert format_size(512) == "512 B"
    assert format_size(1536) == "1.5 KB"
    assert format_size(1048575) == "1 MB"
    assert format_size(1280) == "1.3 KB"


def test_format_small():
    assert format_size(0) == "0 B"
    assert format_size(1) == "1 B"
    assert format_size(1023) == "1023 B"


def test_format_units():
    assert format_size(1024) == "1 KB"
    assert format_size(1024 ** 2) == "1 MB"
    assert format_size(3 * 1024 ** 3) == "3 GB"
    assert format_size(1024 ** 4) == "1 TB"
    assert format_size(1024 ** 2 + 512 * 1024) == "1.5 MB"
    assert format_size(10 * 1024) == "10 KB"


def test_format_rounding_and_boundary():
    assert format_size(1075) == "1 KB"
    assert format_size(1126) == "1.1 KB"
    assert format_size(1048524) == "1023.9 KB"
    assert format_size(1048525) == "1 MB"
    assert format_size(1024 ** 3 - 1) == "1 GB"


def test_format_above_tb():
    assert format_size(2048 * 1024 ** 4) == "2048 TB"
    assert format_size(1024 ** 5) == "1024 TB"


def test_format_invalid():
    for bad in [-1, -1024, 1.5, "10", None]:
        assert raises(format_size, bad), bad


def test_parse_examples():
    assert parse_size("1.5 kb") == 1536
    assert parse_size("2MB") == 2097152
    assert raises(parse_size, "10 XB")


def test_parse_units_and_whitespace():
    assert parse_size("0") == 0
    assert parse_size("123") == 123
    assert parse_size("  3  ") == 3
    assert parse_size("5 B") == 5
    assert parse_size("5b") == 5
    assert parse_size("1 KB") == 1024
    assert parse_size("1Gb") == 1024 ** 3
    assert parse_size("1 tB") == 1024 ** 4
    assert parse_size(" 2 mb ") == 2 * 1024 ** 2


def test_parse_truncation():
    assert parse_size("1.9") == 1
    assert parse_size("0.5KB") == 512
    assert parse_size("0.0009 KB") == 0


def test_parse_invalid():
    for bad in ["-1", "-1 KB", ".5", "5.", "5. KB", "", "   ", "KB", "10 XB", "1 K", "1 KiB",
                "1 2", "1,5", None, 5, b"5"]:
        assert raises(parse_size, bad), bad
