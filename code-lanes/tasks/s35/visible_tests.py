def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_example():
    h = MinHeap()
    h.push("b", 5)
    h.push("a", 5)
    h.push("c", 9)
    assert h.peek_min() == ("a", 5)
    h.decrease_key("c", 1)
    assert h.pop_min() == ("c", 1)
    assert h.pop_min() == ("a", 5)
    assert len(h) == 1


def test_pop_order_by_priority():
    h = MinHeap()
    for k, p in [("x", 3), ("y", 1), ("z", 2)]:
        h.push(k, p)
    assert [h.pop_min()[0] for _ in range(3)] == ["y", "z", "x"]
    assert len(h) == 0


def test_tie_broken_by_smaller_key():
    h = MinHeap()
    h.push(3, 1)
    h.push(1, 1)
    h.push(2, 1)
    assert [h.pop_min() for _ in range(3)] == [(1, 1), (2, 1), (3, 1)]


def test_peek_does_not_remove():
    h = MinHeap()
    h.push("a", 2)
    assert h.peek_min() == ("a", 2)
    assert len(h) == 1
    assert h.peek_min() == ("a", 2)


def test_empty_errors():
    h = MinHeap()
    assert _raises(IndexError, h.pop_min)
    assert _raises(IndexError, h.peek_min)


def test_duplicate_push_keyerror():
    h = MinHeap()
    h.push("a", 1)
    assert _raises(KeyError, h.push, "a", 5)
    assert h.priority("a") == 1
    assert len(h) == 1


def test_decrease_key_rules():
    h = MinHeap()
    h.push("a", 5)
    h.push("b", 7)
    h.decrease_key("b", 2)
    assert h.priority("b") == 2
    assert h.peek_min() == ("b", 2)
    h.decrease_key("a", 5)
    assert h.priority("a") == 5
    assert _raises(ValueError, h.decrease_key, "a", 6)
    assert h.priority("a") == 5
    assert _raises(KeyError, h.decrease_key, "zz", 1)


def test_priority_missing_keyerror():
    h = MinHeap()
    assert _raises(KeyError, h.priority, "a")
    h.push("a", 4)
    assert h.priority("a") == 4


def test_contains_and_repush_after_pop():
    h = MinHeap()
    h.push("a", 1)
    assert "a" in h
    assert "b" not in h
    assert h.pop_min() == ("a", 1)
    assert "a" not in h
    h.push("a", 9)
    assert h.priority("a") == 9
    assert len(h) == 1
