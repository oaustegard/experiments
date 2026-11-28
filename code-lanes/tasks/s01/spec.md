# semver_compare

Write `semver_compare(a: str, b: str) -> int` returning -1, 0 or 1 according to semantic-version precedence of `a` versus `b`.

Version format: `MAJOR.MINOR.PATCH`, optionally followed by `-PRERELEASE`, optionally followed by `+BUILD`. No leading `v`, no whitespace.

- MAJOR, MINOR, PATCH are non-negative decimal integers without leading zeros (`0` is fine). Compare them numerically, in that order.
- PRERELEASE is dot-separated identifiers of `[0-9A-Za-z-]`. A numeric identifier (all digits) must not have leading zeros. A version with a prerelease is lower than the same version without one.
- Two prereleases compare identifier by identifier: numeric identifiers compare numerically; alphanumeric ones compare as plain ASCII strings; a numeric identifier is lower than an alphanumeric one; if all shared identifiers are equal, the one with fewer identifiers is lower.
- BUILD is dot-separated identifiers of `[0-9A-Za-z-]`; it is ignored for comparison.
- Any identifier may not be empty.

Raise `ValueError` if either argument is not a valid version string.

Examples:
```
semver_compare("1.2.3", "1.10.0")            == -1
semver_compare("1.0.0-alpha.2", "1.0.0-alpha.10") == -1
semver_compare("1.0.0+x", "1.0.0+y")         == 0
semver_compare("1.0.0-rc.1", "1.0.0")        == -1
```
