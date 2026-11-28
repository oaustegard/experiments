def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


E = [("a", "b", 1), ("b", "d", 1), ("a", "c", 1), ("c", "d", 1), ("a", "d", 5)]


def test_example_tie_lexicographic():
    assert shortest_path(E, "a", "d") == (2, ["a", "b", "d"])


def test_example_reverse():
    assert shortest_path(E, "d", "a") == (2, ["d", "b", "a"])


def test_example_unreachable():
    assert shortest_path([("a", "b", 2), ("c", "d", 1)], "a", "d") is None


def test_same_node():
    assert shortest_path(E, "c", "c") == (0, ["c"])


def test_parallel_edges_cheapest_counts():
    assert shortest_path([("a", "b", 9), ("a", "b", 2), ("a", "b", 5)], "a", "b") == (2, ["a", "b"])


def test_cheaper_longer_route_wins():
    edges = [("a", "d", 10), ("a", "b", 2), ("b", "c", 2), ("c", "d", 2)]
    assert shortest_path(edges, "a", "d") == (6, ["a", "b", "c", "d"])


def test_undirected():
    assert shortest_path([("x", "y", 3), ("y", "z", 4)], "z", "x") == (7, ["z", "y", "x"])


def test_unknown_node_raises():
    assert _raises(ValueError, shortest_path, E, "a", "zz")
    assert _raises(ValueError, shortest_path, E, "zz", "a")
    assert _raises(ValueError, shortest_path, E, "zz", "zz")


def test_bad_weight_raises():
    assert _raises(ValueError, shortest_path, [("a", "b", 0)], "a", "b")
    assert _raises(ValueError, shortest_path, [("a", "b", -1)], "a", "b")
    assert _raises(ValueError, shortest_path, [("a", "b", True)], "a", "b")
    assert _raises(ValueError, shortest_path, [("a", "b", 1.5)], "a", "b")
    assert _raises(ValueError, shortest_path, [("a", "b", 1), ("b", "c", 0)], "a", "b")


def test_self_edge_ignored():
    assert shortest_path([("a", "a", 1), ("a", "b", 4)], "a", "b") == (4, ["a", "b"])
