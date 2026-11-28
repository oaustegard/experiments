import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(parseRoman("MCMXCIV") == 1994)
check(parseRoman("XLII") == 42)
check(parseRoman("IIII") == nil)
check(parseRoman("mcm") == nil)
check(parseRoman("") == nil)
check(parseRoman("MMMCMXCIX") == 3999)
check(parseRoman("MMMM") == nil)
check(parseRoman("I") == 1)
check(parseRoman("VX") == nil)
check(parseRoman("IC") == nil)

print("PASS \(passed)/\(total)")
