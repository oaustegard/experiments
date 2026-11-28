# LRUCache

```swift
struct LRUCache {
    init(capacity: Int)
    var count: Int { get }
    var keys: [String] { get }
    mutating func get(_ key: String) -> Int?
    mutating func put(_ key: String, _ value: Int)
}
```

A bounded cache from `String` keys to `Int` values that evicts the least recently used entry.

Rules:
- `capacity` is the maximum number of entries. If `capacity <= 0` the cache never stores anything: `put` does nothing, `get` returns `nil`, `count` is 0.
- `get` returns the value for the key, or `nil` if absent. A hit makes that key the most recently used. A miss changes nothing.
- `put` stores the value. If the key already exists its value is replaced and it becomes the most recently used (the count does not change). If the key is new and the cache is full, the least recently used entry is removed first, then the new key is stored as the most recently used.
- `count` is the number of entries held.
- `keys` lists the keys ordered from most recently used to least recently used. Reading `keys`, `count` never changes the order.
- It is a value type: copying a cache gives an independent cache.

Example (capacity 2): `put("a",1)`, `put("b",2)`, `get("a")` returns `1` (so `keys` is `["a", "b"]`), then `put("c",3)` evicts `"b"`. Now `get("b")` returns `nil` and `keys` is `["c", "a"]`.
