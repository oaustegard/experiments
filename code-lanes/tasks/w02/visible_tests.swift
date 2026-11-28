import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(compareSemver("1.2.3", "1.10.0") == -1)
check(compareSemver("1.0.0-alpha.1", "1.0.0-alpha.beta") == -1)
check(compareSemver("1.0.0", "1.0.0-rc.1") == 1)
check(compareSemver("1.0", "1.0.0") == nil)
check(compareSemver("2.0.0", "2.0.0") == 0)
check(compareSemver("1.0.0+build", "1.0.0") == nil)
check(compareSemver("v1.0.0", "1.0.0") == nil)
check(compareSemver("01.0.0", "1.0.0") == nil)
check(compareSemver("99999999999999999999.0.0", "99999999999999999998.0.0") == 1)
check(compareSemver("1.0.0-alpha", "1.0.0-alpha.1") == -1)

print("PASS \(passed)/\(total)")
