import Foundation
var passed = 0
var total = 0
func check(_ c: Bool) { total += 1; if c { passed += 1 } }

check(rleDecode("") == "")
check(rleDecode("3a") == "aaa")
check(rleDecode("3a2b1c") == "aaabbc")
check(rleDecode("10x") == "xxxxxxxxxx")
check(rleDecode("1a") == "a")
check(rleDecode("1a1b1c") == "abc")
check(rleDecode("12a") == String(repeating: "a", count: 12))
check(rleDecode("a") == nil)
check(rleDecode("3") == nil)
check(rleDecode("0a") == nil)
check(rleDecode("03a") == nil)
check(rleDecode("2ab") == nil)
check(rleDecode("2a3") == nil)
check(rleDecode("100000a")?.count == 100000)
check(rleDecode("100001a") == nil)
check(rleDecode("1000000a") == nil)
check(rleDecode("0000001a") == nil)
check(rleDecode("2 ") == "  ")
check(rleDecode("2-") == "--")
check(rleDecode("2\r\n")?.count == 2)
check(rleDecode("3é") == "ééé")
check(rleDecode("2😀") == "😀😀")
check(rleDecode("1a2b3") == nil)
check(rleDecode("12") == nil)
check(rleDecode("a2b") == nil)

print("PASS \(passed)/\(total)")
