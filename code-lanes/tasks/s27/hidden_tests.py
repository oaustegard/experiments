E = [("a", "b", 1), ("b", "d", 1), ("a", "c", 1), ("c", "d", 1), ("a", "d", 5)]

def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_example_tie():
    assert shortest_path(E, "a", "d") == (2, ["a", "b", "d"])

def test_example_reverse():
    assert shortest_path(E, "d", "a") == (2, ["d", "b", "a"])

def test_unreachable():
    assert shortest_path([("a", "b", 2), ("c", "d", 1)], "a", "d") is None

def test_same_node():
    assert shortest_path([("a", "b", 3)], "a", "a") == (0, ["a"])

def test_same_node_unknown():
    assert _raises(lambda: shortest_path([("a", "b", 3)], "z", "z"))

def test_unknown_src_dst():
    assert _raises(lambda: shortest_path(E, "q", "a"))
    assert _raises(lambda: shortest_path(E, "a", "q"))

def test_bad_weights():
    for w in (0, -1, 1.5, "2", True, None):
        assert _raises(lambda: shortest_path([("a", "b", w)], "a", "b")), w

def test_bad_weight_elsewhere_in_graph():
    assert _raises(lambda: shortest_path([("a", "b", 1), ("x", "y", 0)], "a", "b"))

def test_parallel_edges():
    assert shortest_path([("a", "b", 9), ("a", "b", 2), ("a", "b", 5)], "a", "b") == (2, ["a", "b"])

def test_self_edge_ignored():
    assert shortest_path([("a", "a", 1), ("a", "b", 4)], "a", "b") == (4, ["a", "b"])

def test_longer_cheaper_path():
    e = [("s", "t", 10), ("s", "m", 2), ("m", "n", 2), ("n", "t", 2)]
    assert shortest_path(e, "s", "t") == (6, ["s", "m", "n", "t"])

def test_tie_lexicographic_not_by_hops():
    e = [("a", "z", 4), ("a", "b", 1), ("b", "c", 1), ("c", "z", 2)]
    assert shortest_path(e, "a", "z") == (4, ["a", "b", "c", "z"])

def test_tie_picks_smaller_first_hop_even_if_later_hop_larger():
    e = [("s", "a", 1), ("a", "t", 3), ("s", "b", 3), ("b", "t", 1)]
    assert shortest_path(e, "s", "t") == (4, ["s", "a", "t"])

def test_undirected_symmetry():
    e = [("x", "y", 7)]
    assert shortest_path(e, "y", "x") == (7, ["y", "x"])

def test_empty_edges():
    assert _raises(lambda: shortest_path([], "a", "b"))

def test_lexicographic_multichar_names():
    e = [("S", "alpha", 1), ("S", "beta", 1), ("alpha", "T", 1), ("beta", "T", 1)]
    assert shortest_path(e, "S", "T") == (2, ["S", "alpha", "T"])

def test_grid():
    e = []
    n = 30
    for i in range(n):
        for j in range(n):
            if i + 1 < n:
                e.append((f"{i:02d}-{j:02d}", f"{i+1:02d}-{j:02d}", 1))
            if j + 1 < n:
                e.append((f"{i:02d}-{j:02d}", f"{i:02d}-{j+1:02d}", 1))
    d, p = shortest_path(e, "00-00", "29-29")
    assert d == 58 and len(p) == 59
    assert p[0] == "00-00" and p[-1] == "29-29"
    # lexicographically smallest: go down the j axis first
    assert p[1] == "00-01"
