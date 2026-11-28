def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_equal():
    assert semver_compare("1.2.3", "1.2.3") == 0


def test_patch_minor_major_order():
    assert semver_compare("1.2.3", "1.2.4") == -1
    assert semver_compare("1.3.0", "1.2.9") == 1
    assert semver_compare("2.0.0", "1.99.99") == 1


def test_numeric_not_lexicographic():
    assert semver_compare("1.2.3", "1.10.0") == -1
    assert semver_compare("10.0.0", "9.0.0") == 1


def test_zero_version():
    assert semver_compare("0.0.0", "0.0.0") == 0
    assert semver_compare("0.0.0", "0.0.1") == -1


def test_prerelease_lower_than_release():
    assert semver_compare("1.0.0-rc.1", "1.0.0") == -1
    assert semver_compare("1.0.0", "1.0.0-rc.1") == 1


def test_prerelease_numeric_identifiers():
    assert semver_compare("1.0.0-alpha.2", "1.0.0-alpha.10") == -1
    assert semver_compare("1.0.0-1", "1.0.0-2") == -1


def test_numeric_lower_than_alnum():
    assert semver_compare("1.0.0-1", "1.0.0-alpha") == -1
    assert semver_compare("1.0.0-alpha.1", "1.0.0-alpha.beta") == -1
    assert semver_compare("1.0.0-99999", "1.0.0-a") == -1


def test_alnum_ascii_order():
    assert semver_compare("1.0.0-alpha", "1.0.0-beta") == -1
    assert semver_compare("1.0.0-Zeta", "1.0.0-alpha") == -1  # uppercase before lowercase
    assert semver_compare("1.0.0-a-b", "1.0.0-a-c") == -1


def test_fewer_identifiers_lower():
    assert semver_compare("1.0.0-alpha", "1.0.0-alpha.1") == -1
    assert semver_compare("1.0.0-alpha.1", "1.0.0-alpha") == 1


def test_full_chain_order():
    chain = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta",
             "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0"]
    for i in range(len(chain)):
        for j in range(len(chain)):
            exp = (i > j) - (i < j)
            assert semver_compare(chain[i], chain[j]) == exp, (chain[i], chain[j])


def test_build_ignored():
    assert semver_compare("1.0.0+x", "1.0.0+y") == 0
    assert semver_compare("1.0.0+999", "1.0.0") == 0
    assert semver_compare("1.0.0-a+z", "1.0.0-a+b") == 0
    assert semver_compare("1.0.0-a+z", "1.0.0-b+a") == -1


def test_hyphen_in_prerelease_and_build():
    assert semver_compare("1.0.0-a-1+b-2", "1.0.0-a-1") == 0


def test_invalid_part_count():
    assert _raises(ValueError, semver_compare, "1.2", "1.2.3")
    assert _raises(ValueError, semver_compare, "1.2.3", "1.2.3.4")
    assert _raises(ValueError, semver_compare, "", "1.0.0")


def test_invalid_leading_zero():
    assert _raises(ValueError, semver_compare, "01.2.3", "1.2.3")
    assert _raises(ValueError, semver_compare, "1.2.3", "1.02.3")
    assert _raises(ValueError, semver_compare, "1.0.0-01", "1.0.0")


def test_leading_zero_alnum_ok():
    assert semver_compare("1.0.0-0a", "1.0.0-0b") == -1
    assert semver_compare("1.0.0-0", "1.0.0-1") == -1


def test_invalid_chars_and_prefix():
    assert _raises(ValueError, semver_compare, "v1.2.3", "1.2.3")
    assert _raises(ValueError, semver_compare, " 1.2.3", "1.2.3")
    assert _raises(ValueError, semver_compare, "1.2.x", "1.2.3")
    assert _raises(ValueError, semver_compare, "1.2.3", "1.-2.3")


def test_invalid_empty_identifiers():
    assert _raises(ValueError, semver_compare, "1.0.0-", "1.0.0")
    assert _raises(ValueError, semver_compare, "1.0.0-a..b", "1.0.0")
    assert _raises(ValueError, semver_compare, "1.0.0+", "1.0.0")
    assert _raises(ValueError, semver_compare, "1.0.0-a+b..c", "1.0.0")
    assert _raises(ValueError, semver_compare, "1.0.0-a.", "1.0.0")


def test_invalid_second_argument():
    assert _raises(ValueError, semver_compare, "1.0.0", "nope")


def test_large_numbers():
    assert semver_compare("1.0.123456789012345678901234567890", "1.0.123456789012345678901234567891") == -1
