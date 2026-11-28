import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

check(topWords("the cat the dog the end", 1) == ["the:3"])
check(topWords("b a c", 2) == ["a:1", "b:1"])
check(topWords("Go go, GO! stop.", 5) == ["go:3", "stop:1"])
check(topWords("don't", 5) == ["don:1", "t:1"])
check(topWords("a b", 0) == [])
check(topWords("a b", -3) == [])
check(topWords("", 3) == [])
check(topWords("!!! ...", 3) == [])
check(topWords("x1 a 1 b", 4) == ["1:1", "a:1", "b:1", "x1:1"])
check(topWords("caf\u{E9} caf", 5) == ["caf:2"])

print("PASS \(passed)/\(total)")
