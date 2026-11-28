# compareSemver

```swift
func compareSemver(_ a: String, _ b: String) -> Int?
```

Compare two semantic version strings. Return `-1` if `a` has lower precedence than `b`, `0` if equal, `1` if higher, and `nil` if either string is invalid.

Valid format: `MAJOR.MINOR.PATCH` optionally followed by `-` and a prerelease. Build metadata (`+...`) is not supported and is invalid. No leading `v`, no whitespace.
- MAJOR, MINOR, PATCH: non-empty ASCII digits with no leading zero (except `0` itself). They can be arbitrarily long, so do not assume they fit in an integer.
- Prerelease: everything after the first `-`. It is dot-separated identifiers. Each identifier is non-empty and made of `[0-9A-Za-z-]`. An identifier of only digits must have no leading zero (except `0`).

Precedence:
1. Compare MAJOR, MINOR, PATCH numerically, in order.
2. If equal, a version with a prerelease is lower than one without.
3. Otherwise compare prerelease identifiers left to right: two numeric identifiers compare by numeric value; a numeric identifier is lower than a non-numeric one; two non-numeric identifiers compare by ASCII order (uppercase before lowercase). If all shared identifiers are equal, the one with fewer identifiers is lower.

Examples:
- `compareSemver("1.2.3", "1.10.0")` returns `-1`
- `compareSemver("1.0.0-alpha.1", "1.0.0-alpha.beta")` returns `-1`
- `compareSemver("1.0.0", "1.0.0-rc.1")` returns `1`
- `compareSemver("1.0", "1.0.0")` returns `nil`
