def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def test_example_eviction():
    c = LRUCache(2)
    c.put("a", 1)
    c.put("b", 2)
    assert c.get("a") == 1
    c.put("c", 3)
    assert c.keys() == ["a", "c"]
    assert c.get("b") is None


def test_example_update_counts_as_use():
    c = LRUCache(2)
    c.put(1, "x")
    c.put(2, "y")
    c.put(1, "z")
    assert c.keys() == [2, 1]
    assert c.get(1) == "z"


def test_len_and_contains():
    c = LRUCache(3)
    assert len(c) == 0
    c.put("a", 1)
    c.put("b", 2)
    assert len(c) == 2
    assert "a" in c
    assert "z" not in c


def test_contains_is_not_a_use():
    c = LRUCache(2)
    c.put("a", 1)
    c.put("b", 2)
    assert "a" in c
    c.put("c", 3)
    assert c.keys() == ["b", "c"]
    assert "a" not in c


def test_miss_changes_nothing():
    c = LRUCache(2)
    c.put("a", 1)
    c.put("b", 2)
    assert c.get("zzz") is None
    assert c.keys() == ["a", "b"]
    assert len(c) == 2


def test_capacity_zero_stores_nothing():
    c = LRUCache(0)
    c.put("a", 1)
    assert len(c) == 0
    assert c.get("a") is None
    assert c.keys() == []


def test_capacity_one():
    c = LRUCache(1)
    c.put("a", 1)
    c.put("b", 2)
    assert c.keys() == ["b"]
    assert c.get("a") is None


def test_invalid_capacity():
    assert _raises(ValueError, LRUCache, -1)
    assert _raises(ValueError, LRUCache, True)
    assert _raises(ValueError, LRUCache, 2.0)
    assert _raises(ValueError, LRUCache, "3")
