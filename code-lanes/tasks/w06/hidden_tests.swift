import Foundation
var passed = 0
var total = 0
func check(_ t: String, _ k: Int, _ e: [String]) { total += 1; if topWords(t, k) == e { passed += 1 } }

check("", 3, [])
check("a b c", 0, [])
check("a b c", -1, [])
check("the cat the dog the end", 1, ["the:3"])
check("b a c", 2, ["a:1", "b:1"])
check("Go go GO", 5, ["go:3"])
check("hello, world! hello.", 2, ["hello:2", "world:1"])
check("a1 a1 b2", 2, ["a1:2", "b2:1"])
check("don't don't", 5, ["don:2", "t:2"])
check("café café", 5, ["caf:2"])
check("x y x", 10, ["x:2", "y:1"])
check("b b a a c", 3, ["a:2", "b:2", "c:1"])
check("b 2 2 b", 2, ["2:2", "b:2"])
check("zeta alpha beta alpha zeta", 3, ["alpha:2", "zeta:2", "beta:1"])
check("   ", 3, [])
check("---", 3, [])
check("b a", 1, ["a:1"])
check("Apple apple APPLE banana Banana cherry", 2, ["apple:3", "banana:2"])
check("a\tb\na", 2, ["a:2", "b:1"])
check("Go go, GO! stop.", 5, ["go:3", "stop:1"])
check("😀 a 😀 b a", 5, ["a:2", "b:1"])
check("10 9 10 9 100", 3, ["10:2", "9:2", "100:1"])
check("one-two-one", 2, ["one:2", "two:1"])
check("A a B b C", 2, ["a:2", "b:2"])

print("PASS \(passed)/\(total)")
