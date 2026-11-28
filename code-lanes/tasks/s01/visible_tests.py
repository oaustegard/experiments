def raises(f, *a):
    try:
        f(*a)
    except ValueError:
        return True
    return False


def test_spec_examples():
    assert semver_compare("1.2.3", "1.10.0") == -1
    assert semver_compare("1.0.0-alpha.2", "1.0.0-alpha.10") == -1
    assert semver_compare("1.0.0+x", "1.0.0+y") == 0
    assert semver_compare("1.0.0-rc.1", "1.0.0") == -1


def test_numeric_order_and_reverse():
    assert semver_compare("2.0.0", "1.9.9") == 1
    assert semver_compare("1.2.0", "1.10.0") == -1
    assert semver_compare("1.0.9", "1.0.10") == -1
    assert semver_compare("1.0.10", "1.0.9") == 1
    assert semver_compare("3.4.5", "3.4.5") == 0
    assert semver_compare("0.0.0", "0.0.0") == 0


def test_prerelease_lower_than_release():
    assert semver_compare("1.0.0", "1.0.0-rc.1") == 1
    assert semver_compare("2.0.0-alpha", "1.9.9") == 1


def test_prerelease_identifier_rules():
    assert semver_compare("1.0.0-alpha", "1.0.0-beta") == -1
    assert semver_compare("1.0.0-1", "1.0.0-alpha") == -1
    assert semver_compare("1.0.0-alpha", "1.0.0-1") == 1
    assert semver_compare("1.0.0-alpha", "1.0.0-alpha.1") == -1
    assert semver_compare("1.0.0-alpha.1", "1.0.0-alpha") == 1
    assert semver_compare("1.0.0-2", "1.0.0-10") == -1
    assert semver_compare("1.0.0-Z", "1.0.0-a") == -1


def test_build_ignored():
    assert semver_compare("1.0.0-rc.1+build.5", "1.0.0-rc.1+other") == 0
    assert semver_compare("1.0.1+a", "1.0.0+z") == 1


def test_invalid_versions_raise():
    for bad in ["1.2", "1.2.3.4", "v1.0.0", "01.0.0", "1.00.0", "1.0.0-", "1.0.0+",
                "1.0.0-01", "1.0.0-a..b", "1.0.0-a.", "1.0.0 ", "", "1.0.x", "1.0.0-a_b"]:
        assert raises(semver_compare, bad, "1.0.0"), bad
        assert raises(semver_compare, "1.0.0", bad), bad
