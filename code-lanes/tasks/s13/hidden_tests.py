def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_format_bytes():
    assert format_size(0) == "0 B"
    assert format_size(1) == "1 B"
    assert format_size(512) == "512 B"
    assert format_size(1023) == "1023 B"


def test_format_kb():
    assert format_size(1024) == "1 KB"
    assert format_size(1536) == "1.5 KB"
    assert format_size(2048) == "2 KB"
    assert format_size(10 * 1024) == "10 KB"


def test_format_half_up():
    assert format_size(1280) == "1.3 KB"      # 1.25 exactly
    assert format_size(1024 + 51) == "1 KB"   # 1.0498
    assert format_size(1024 + 52) == "1.1 KB"  # 1.0508
    assert format_size(1024 * 3 + 512) == "3.5 KB"


def test_format_promote_on_rounding():
    assert format_size(1048575) == "1 MB"
    assert format_size(1048525) == "1 MB"       # 1023.9502 KB rounds to 1024.0


def test_format_just_below_promotion():
    assert format_size(1048524) == "1023.9 KB"  # 1023.9492 KB
    assert format_size(1024 * 1023) == "1023 KB"
    assert format_size(1024 * 1023 + 512) == "1023.5 KB"


def test_format_mb_gb_tb():
    assert format_size(1024 ** 2) == "1 MB"
    assert format_size(3 * 1024 ** 2 // 2) == "1.5 MB"
    assert format_size(1024 ** 3) == "1 GB"
    assert format_size(5 * 1024 ** 3) == "5 GB"
    assert format_size(1024 ** 4) == "1 TB"


def test_format_above_tb():
    assert format_size(2048 * 1024 ** 4) == "2048 TB"
    assert format_size(1024 ** 5) == "1024 TB"


def test_format_gb_promotion():
    assert format_size(1024 ** 3 - 1) == "1 GB"


def test_format_invalid():
    assert _raises(ValueError, format_size, -1)
    assert _raises(ValueError, format_size, 1.5)
    assert _raises(ValueError, format_size, "10")
    assert _raises(ValueError, format_size, None)


def test_parse_basic():
    assert parse_size("0") == 0
    assert parse_size("512") == 512
    assert parse_size("512 B") == 512
    assert parse_size("1 KB") == 1024
    assert parse_size("2MB") == 2097152


def test_parse_decimal():
    assert parse_size("1.5 KB") == 1536
    assert parse_size("0.5 MB") == 524288
    assert parse_size("2.25 GB") == int(2.25 * 1024 ** 3)


def test_parse_truncates():
    assert parse_size("0.1 KB") == 102
    assert parse_size("1.9") == 1
    assert parse_size("0.99 B") == 0


def test_parse_case_insensitive():
    assert parse_size("1.5 kb") == 1536
    assert parse_size("3 Gb") == 3 * 1024 ** 3
    assert parse_size("1 tb") == 1024 ** 4
    assert parse_size("7 b") == 7


def test_parse_whitespace():
    assert parse_size("  4  KB  ") == 4096
    assert parse_size("\t4KB\n") == 4096


def test_parse_exact_large():
    assert parse_size("1 TB") == 1099511627776
    assert parse_size("0.3 TB") == int(__import__("fractions").Fraction(3, 10) * 1024 ** 4)


def test_parse_invalid_unit():
    assert _raises(ValueError, parse_size, "10 XB")
    assert _raises(ValueError, parse_size, "10 K")
    assert _raises(ValueError, parse_size, "10 PB")
    assert _raises(ValueError, parse_size, "10 KiB")
    assert _raises(ValueError, parse_size, "10 bytes")


def test_parse_invalid_number():
    assert _raises(ValueError, parse_size, "-5 KB")
    assert _raises(ValueError, parse_size, ".5 KB")
    assert _raises(ValueError, parse_size, "5. KB")
    assert _raises(ValueError, parse_size, "1.2.3 KB")
    assert _raises(ValueError, parse_size, "+5")
    assert _raises(ValueError, parse_size, "1e3")


def test_parse_empty_and_junk():
    assert _raises(ValueError, parse_size, "")
    assert _raises(ValueError, parse_size, "   ")
    assert _raises(ValueError, parse_size, "KB")
    assert _raises(ValueError, parse_size, "1 2 KB")
    assert _raises(ValueError, parse_size, "1 KB KB")


def test_parse_non_string():
    assert _raises(ValueError, parse_size, 10)
    assert _raises(ValueError, parse_size, None)


def test_roundtrip_exact_values():
    for n in [0, 1, 1023, 1024, 1536, 1024 ** 2, 5 * 1024 ** 3]:
        assert parse_size(format_size(n)) == n
