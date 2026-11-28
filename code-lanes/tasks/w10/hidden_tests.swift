import Foundation
var passed = 0
var total = 0
func check(_ c: Bool) { total += 1; if c { passed += 1 } }

do {
    var c = LRUCache(capacity: 2)
    check(c.count == 0 && c.keys == [])
    check(c.get("x") == nil)
    c.put("a", 1)
    c.put("b", 2)
    check(c.keys == ["b", "a"])
    check(c.get("a") == 1)
    check(c.keys == ["a", "b"])
    c.put("c", 3)
    check(c.get("b") == nil)
    check(c.keys == ["c", "a"])
    check(c.get("a") == 1)
    check(c.keys == ["a", "c"])
    check(c.count == 2)
}
do {
    var c = LRUCache(capacity: 2)
    c.put("a", 1)
    c.put("b", 2)
    c.put("a", 10)
    check(c.count == 2)
    check(c.keys == ["a", "b"])
    c.put("c", 3)
    check(c.get("b") == nil)
    check(c.get("a") == 10)
}
do {
    var c = LRUCache(capacity: 2)
    c.put("a", 1)
    c.put("b", 2)
    _ = c.get("zzz")
    check(c.keys == ["b", "a"])
    c.put("a", 1)
    check(c.keys == ["a", "b"])
}
do {
    var c = LRUCache(capacity: 0)
    c.put("a", 1)
    check(c.count == 0 && c.get("a") == nil && c.keys == [])
    var d = LRUCache(capacity: -3)
    d.put("a", 1)
    check(d.count == 0 && d.get("a") == nil)
}
do {
    var c = LRUCache(capacity: 1)
    c.put("a", 1)
    c.put("b", 2)
    check(c.keys == ["b"])
    check(c.get("a") == nil)
    check(c.get("b") == 2)
    c.put("b", 5)
    check(c.get("b") == 5 && c.count == 1)
}
do {
    var c = LRUCache(capacity: 3)
    c.put("a", 1); c.put("b", 2); c.put("c", 3)
    _ = c.get("a")
    c.put("d", 4)
    check(c.keys == ["d", "a", "c"])
    check(c.get("b") == nil)
    c.put("e", 5)
    check(c.keys == ["e", "d", "a"])
}
do {
    var c = LRUCache(capacity: 2)
    c.put("zero", 0)
    check(c.get("zero") == 0)
    c.put("", 7)
    check(c.get("") == 7)
    check(c.keys == ["", "zero"])
}
do {
    var c = LRUCache(capacity: 2)
    c.put("a", 1)
    var d = c
    d.put("b", 2)
    d.put("c", 3)
    check(c.keys == ["a"] && c.count == 1)
    check(d.keys == ["c", "b"] && d.get("a") == nil)
}

print("PASS \(passed)/\(total)")
