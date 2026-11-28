import Foundation

var passed = 0
var total = 0
func check(_ cond: Bool) { total += 1; if cond { passed += 1 } }

var c = LRUCache(capacity: 2)
c.put("a", 1)
c.put("b", 2)
check(c.get("a") == 1)
check(c.keys == ["a", "b"])
c.put("c", 3)
check(c.get("b") == nil)
check(c.keys == ["c", "a"])
check(c.count == 2)
var z = LRUCache(capacity: 0)
z.put("a", 1)
check(z.get("a") == nil && z.count == 0)
var d = LRUCache(capacity: 3)
d.put("x", 1); d.put("y", 2)
d.put("x", 9)
check(d.count == 2 && d.keys == ["x", "y"] && d.get("x") == 9)
var e = d
e.put("q", 5)
check(d.count == 2 && e.count == 3)
var f = LRUCache(capacity: 2)
f.put("a", 1); f.put("b", 2)
_ = f.get("zzz")
check(f.keys == ["b", "a"])

print("PASS \(passed)/\(total)")
