def _raises(exc, f, *a):
    try:
        f(*a)
    except exc:
        return True
    except Exception:
        return False
    return False


def _valid(nodes, edges, out):
    assert sorted(out) == sorted(set(nodes))
    pos = {n: i for i, n in enumerate(out)}
    for a, b in edges:
        assert pos[a] < pos[b]


def test_example_one_edge():
    assert topo_sort(["a", "b", "c"], [("c", "a")]) == ["b", "c", "a"]


def test_example_ints():
    assert topo_sort([3, 1, 2, 4], [(3, 1), (4, 2)]) == [3, 1, 4, 2]


def test_example_cycle():
    assert _raises(ValueError, topo_sort, ["x", "y"], [("x", "y"), ("y", "x")])


def test_no_edges_sorted():
    assert topo_sort([3, 1, 2], []) == [1, 2, 3]


def test_empty():
    assert topo_sort([], []) == []


def test_duplicate_nodes_and_edges():
    assert topo_sort(["b", "a", "b"], [("a", "b"), ("a", "b")]) == ["a", "b"]


def test_self_edge_is_cycle():
    assert _raises(ValueError, topo_sort, ["a", "b"], [("a", "a")])


def test_unknown_node_in_edge():
    assert _raises(ValueError, topo_sort, ["a", "b"], [("a", "q")])
    assert _raises(ValueError, topo_sort, ["a", "b"], [("q", "a")])


def test_smallest_available_chosen():
    nodes = [1, 2, 3, 4, 5]
    edges = [(5, 1), (4, 2), (3, 2)]
    out = topo_sort(nodes, edges)
    _valid(nodes, edges, out)
    assert out == [3, 4, 2, 5, 1]


def test_longer_cycle():
    assert _raises(ValueError, topo_sort, [1, 2, 3, 4], [(1, 2), (2, 3), (3, 1), (3, 4)])
