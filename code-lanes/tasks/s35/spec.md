# MinHeap

Write a class `MinHeap` (no constructor arguments): a priority queue of unique keys with updatable priorities.

- `push(key, priority)`: adds a key. If `key` is already present raise `KeyError`.
- `pop_min()`: removes and returns `(key, priority)` with the lowest priority. Ties on priority are broken by the smaller key (keys are mutually comparable). Empty heap raises `IndexError`.
- `peek_min()`: same result as `pop_min()` but removes nothing.
- `decrease_key(key, new_priority)`: lowers the priority of an existing key. Missing key raises `KeyError`; a `new_priority` strictly greater than the current one raises `ValueError`. Setting it equal is allowed and changes nothing.
- `priority(key)`: current priority, `KeyError` if missing.
- `key in heap`, `len(heap)`: membership and item count. A key that was popped can be pushed again.

Example:
```
h = MinHeap()
h.push("b", 5); h.push("a", 5); h.push("c", 9)
h.peek_min()            # ("a", 5)   (tie: a < b)
h.decrease_key("c", 1)
h.pop_min()             # ("c", 1)
h.pop_min()             # ("a", 5)
len(h)                  # 1
```
