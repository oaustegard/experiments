def test_basic_get_put():
    c = LRUCache(2)
    c.put("a", 1); c.put("b", 2)
    assert c.get("a") == 1
    assert c.get("b") == 2

def test_evicts_lru():
    c = LRUCache(2)
    c.put("a", 1); c.put("b", 2)
    c.get("a")
    c.put("c", 3)
    assert c.keys() == ["a", "c"]
    assert c.get("b") is None

def test_update_counts_as_use():
    c = LRUCache(2)
    c.put(1, "x"); c.put(2, "y"); c.put(1, "z")
    assert c.keys() == [2, 1]
    c.put(3, "w")
    assert c.keys() == [1, 3]
    assert c.get(1) == "z"

def test_update_does_not_grow():
    c = LRUCache(2)
    c.put(1, 1); c.put(1, 2); c.put(1, 3)
    assert len(c) == 1
    assert c.get(1) == 3

def test_miss_changes_nothing():
    c = LRUCache(3)
    c.put(1, 1); c.put(2, 2)
    assert c.get(9) is None
    assert c.keys() == [1, 2]
    assert len(c) == 2

def test_contains_not_a_use():
    c = LRUCache(2)
    c.put("a", 1); c.put("b", 2)
    assert "a" in c
    assert "z" not in c
    c.put("c", 3)
    assert "a" not in c
    assert c.keys() == ["b", "c"]

def test_capacity_zero():
    c = LRUCache(0)
    c.put("a", 1)
    assert len(c) == 0
    assert c.get("a") is None
    assert c.keys() == []
    assert "a" not in c

def test_capacity_one():
    c = LRUCache(1)
    c.put("a", 1); c.put("b", 2)
    assert c.keys() == ["b"]
    assert c.get("a") is None
    c.put("b", 5)
    assert c.get("b") == 5

def test_bad_capacity():
    for bad in (-1, 1.5, "3", None, True):
        try:
            LRUCache(bad)
        except ValueError:
            continue
        assert False, bad

def test_falsy_values():
    c = LRUCache(2)
    c.put("a", 0); c.put("b", "")
    assert c.get("a") == 0
    assert c.get("b") == ""
    assert c.keys() == ["a", "b"]

def test_get_reorders_keys():
    c = LRUCache(3)
    for k in "abc":
        c.put(k, k.upper())
    c.get("a")
    assert c.keys() == ["b", "c", "a"]
    c.get("c")
    assert c.keys() == ["b", "a", "c"]

def test_many_operations():
    c = LRUCache(100)
    for i in range(1000):
        c.put(i, i * 2)
    assert len(c) == 100
    assert c.keys() == list(range(900, 1000))
    assert c.get(899) is None
    assert c.get(950) == 1900
    assert c.keys()[-1] == 950

def test_tuple_keys():
    c = LRUCache(2)
    c.put((1, 2), "p"); c.put((3, 4), "q")
    assert c.get((1, 2)) == "p"
    c.put((5, 6), "r")
    assert (3, 4) not in c
    assert (1, 2) in c

def test_eviction_after_update_of_oldest():
    c = LRUCache(3)
    c.put("a", 1); c.put("b", 2); c.put("c", 3)
    c.put("a", 10)
    c.put("d", 4)
    assert c.keys() == ["c", "a", "d"]
    assert c.get("b") is None

def test_independent_instances():
    a = LRUCache(1); b = LRUCache(1)
    a.put(1, 1)
    assert len(b) == 0
