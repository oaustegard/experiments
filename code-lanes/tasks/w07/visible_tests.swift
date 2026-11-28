import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(isValidISODate("2024-02-29"))
check(!isValidISODate("2023-02-29"))
check(!isValidISODate("2024-4-05"))
check(!isValidISODate("1900-02-29"))
check(isValidISODate("2000-02-29"))
check(!isValidISODate("0000-01-01"))
check(!isValidISODate("2024-13-01"))
check(!isValidISODate("2024-04-31"))
check(!isValidISODate(" 2024-01-01"))
check(!isValidISODate(""))

print("PASS \(passed)/\(total)")
