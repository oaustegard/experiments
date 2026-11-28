# LRUCache

Write a class `LRUCache(capacity)` in Python.

- `capacity` is an int >= 0, otherwise `ValueError` (bool or non-int also `ValueError`).
- `put(key, value)`: stores the pair. Updating an existing key replaces its value and counts as a use. If the number of items then exceeds `capacity`, the least recently used item is evicted. With capacity 0 nothing is ever stored.
- `get(key)`: returns the value, or `None` if absent. A hit counts as a use; a miss changes nothing.
- `key in cache` reports presence and does NOT count as a use.
- `len(cache)` is the number of stored items.
- `keys()` returns a list of the keys ordered from least recently used to most recently used.

Examples:
```
c = LRUCache(2); c.put("a", 1); c.put("b", 2)
c.get("a")        # 1   (order is now b, a)
c.put("c", 3)     # evicts "b"
c.keys()          # ["a", "c"]
c.get("b")        # None
```
```
c = LRUCache(2); c.put(1, "x"); c.put(2, "y"); c.put(1, "z")
c.keys()          # [2, 1]
```
