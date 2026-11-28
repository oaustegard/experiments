def _raises(exc, f):
    try:
        f()
    except exc:
        return True
    return False

def test_example():
    h = MinHeap()
    h.push("b", 5); h.push("a", 5); h.push("c", 9)
    assert h.peek_min() == ("a", 5)
    h.decrease_key("c", 1)
    assert h.pop_min() == ("c", 1)
    assert h.pop_min() == ("a", 5)
    assert len(h) == 1

def test_empty_errors():
    h = MinHeap()
    assert _raises(IndexError, h.pop_min)
    assert _raises(IndexError, h.peek_min)
    assert len(h) == 0

def test_duplicate_push():
    h = MinHeap()
    h.push("a", 1)
    assert _raises(KeyError, lambda: h.push("a", 0))
    assert len(h) == 1
    assert h.priority("a") == 1

def test_pop_order():
    h = MinHeap()
    for k, p in [("x", 3), ("y", 1), ("z", 2), ("w", 0)]:
        h.push(k, p)
    assert [h.pop_min() for _ in range(4)] == [("w", 0), ("y", 1), ("z", 2), ("x", 3)]

def test_tie_by_key():
    h = MinHeap()
    for k in [5, 3, 9, 1, 7]:
        h.push(k, 10)
    assert [h.pop_min()[0] for _ in range(5)] == [1, 3, 5, 7, 9]

def test_decrease_missing():
    h = MinHeap()
    assert _raises(KeyError, lambda: h.decrease_key("q", 1))

def test_decrease_increase_rejected():
    h = MinHeap()
    h.push("a", 5)
    assert _raises(ValueError, lambda: h.decrease_key("a", 6))
    assert h.priority("a") == 5

def test_decrease_equal_ok():
    h = MinHeap()
    h.push("a", 5); h.push("b", 5)
    h.decrease_key("a", 5)
    assert h.priority("a") == 5
    assert len(h) == 2
    assert h.pop_min() == ("a", 5)
    assert h.pop_min() == ("b", 5)

def test_decrease_reorders():
    h = MinHeap()
    h.push("a", 1); h.push("b", 2); h.push("c", 3)
    h.decrease_key("c", 0)
    assert h.peek_min() == ("c", 0)
    assert h.priority("c") == 0

def test_decrease_to_tie_uses_key_order():
    h = MinHeap()
    h.push("a", 1); h.push("z", 5)
    h.decrease_key("z", 1)
    assert h.pop_min() == ("a", 1)
    assert h.pop_min() == ("z", 1)

def test_multiple_decreases():
    h = MinHeap()
    h.push("a", 10); h.push("b", 4)
    h.decrease_key("a", 8); h.decrease_key("a", 3); h.decrease_key("a", 2)
    assert h.pop_min() == ("a", 2)
    assert h.pop_min() == ("b", 4)
    assert len(h) == 0
    assert _raises(IndexError, h.pop_min)

def test_peek_no_remove():
    h = MinHeap()
    h.push(1, 1)
    assert h.peek_min() == (1, 1)
    assert h.peek_min() == (1, 1)
    assert len(h) == 1

def test_contains_and_len():
    h = MinHeap()
    h.push("a", 1); h.push("b", 2)
    assert "a" in h and "c" not in h
    h.pop_min()
    assert "a" not in h
    assert len(h) == 1

def test_repush_after_pop():
    h = MinHeap()
    h.push("a", 1)
    h.pop_min()
    h.push("a", 7)
    assert h.priority("a") == 7
    assert h.pop_min() == ("a", 7)

def test_repush_after_decrease_and_pop():
    h = MinHeap()
    h.push("a", 5); h.push("b", 6)
    h.decrease_key("a", 1)
    assert h.pop_min() == ("a", 1)
    h.push("a", 9)
    assert h.pop_min() == ("b", 6)
    assert h.pop_min() == ("a", 9)

def test_priority_missing():
    h = MinHeap()
    assert _raises(KeyError, lambda: h.priority("a"))
    h.push("a", 1); h.pop_min()
    assert _raises(KeyError, lambda: h.priority("a"))

def test_float_and_negative_priorities():
    h = MinHeap()
    h.push("a", -1.5); h.push("b", -2); h.push("c", 0)
    assert h.pop_min() == ("b", -2)
    assert h.pop_min() == ("a", -1.5)

def test_dijkstra_like_load():
    import random
    rnd = random.Random(3)
    h = MinHeap()
    ref = {}
    for i in range(3000):
        h.push(i, rnd.randint(100, 10 ** 6)); ref[i] = h.priority(i)
    for i in range(0, 3000, 2):
        np = rnd.randint(0, ref[i])
        h.decrease_key(i, np); ref[i] = np
    order = sorted(ref.items(), key=lambda kv: (kv[1], kv[0]))
    got = [h.pop_min() for _ in range(3000)]
    assert got == order
