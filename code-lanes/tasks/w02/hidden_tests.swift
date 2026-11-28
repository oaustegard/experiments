import Foundation
var passed = 0
var total = 0
func check(_ a: String, _ b: String, _ e: Int?) {
    total += 1
    if compareSemver(a, b) == e { passed += 1 }
}

check("1.0.0", "1.0.0", 0)
check("1.0.0", "2.0.0", -1)
check("2.0.0", "1.9.9", 1)
check("1.2.3", "1.10.0", -1)
check("1.0.0-alpha", "1.0.0", -1)
check("1.0.0", "1.0.0-rc.1", 1)
check("1.0.0-alpha", "1.0.0-alpha.1", -1)
check("1.0.0-alpha.1", "1.0.0-alpha.beta", -1)
check("1.0.0-alpha.beta", "1.0.0-beta", -1)
check("1.0.0-beta", "1.0.0-beta.2", -1)
check("1.0.0-beta.2", "1.0.0-beta.11", -1)
check("1.0.0-beta.11", "1.0.0-rc.1", -1)
check("1.0.0-rc.1", "1.0.0", -1)
check("1.0.0-0", "1.0.0-1", -1)
check("1.0.0-A", "1.0.0-a", -1)
check("1.0.0-1a", "1.0.0-2", 1)
check("1.0.0-a-b", "1.0.0-a-b", 0)
check("99999999999999999999.0.0", "99999999999999999998.0.0", 1)
check("1.0.0-rc.1", "2.0.0-alpha", -1)
check("1.0", "1.0.0", nil)
check("1.0.0", "bad", nil)
check("1.0.0.0", "1.0.0", nil)
check("01.0.0", "1.0.0", nil)
check("1.0.0-", "1.0.0", nil)
check("1.0.0-01", "1.0.0", nil)
check("", "1.0.0", nil)
check("v1.0.0", "1.0.0", nil)
check("1.0.0-a..b", "1.0.0", nil)
check("1.0.0-a_b", "1.0.0", nil)
check("1.0.0+build", "1.0.0", nil)

print("PASS \(passed)/\(total)")
