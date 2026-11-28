import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(rleDecode("3a2b1c") == "aaabbc")
check(rleDecode("10x") == "xxxxxxxxxx")
check(rleDecode("") == "")
check(rleDecode("2ab") == nil)
check(rleDecode("0a") == nil)
check(rleDecode("03a") == nil)
check(rleDecode("3") == nil)
check(rleDecode("2 1!") == "  !")
check(rleDecode("2😀") == "😀😀")
check(rleDecode("1000000a") == nil)

print("PASS \(passed)/\(total)")
