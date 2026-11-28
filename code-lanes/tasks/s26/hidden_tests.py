def _raises(f):
    try:
        f()
    except ValueError:
        return True
    return False

def test_example1():
    assert topo_sort(["a", "b", "c"], [("c", "a")]) == ["b", "c", "a"]

def test_example2():
    assert topo_sort([3, 1, 2, 4], [(3, 1), (4, 2)]) == [3, 1, 4, 2]

def test_cycle_two():
    assert _raises(lambda: topo_sort(["x", "y"], [("x", "y"), ("y", "x")]))

def test_self_loop():
    assert _raises(lambda: topo_sort(["a"], [("a", "a")]))

def test_unknown_node():
    assert _raises(lambda: topo_sort(["a"], [("a", "b")]))
    assert _raises(lambda: topo_sort(["a"], [("z", "a")]))

def test_empty():
    assert topo_sort([], []) == []

def test_no_edges_sorted():
    assert topo_sort(["c", "a", "b"], []) == ["a", "b", "c"]

def test_duplicate_nodes():
    assert topo_sort(["b", "a", "b"], []) == ["a", "b"]

def test_duplicate_edges():
    assert topo_sort([1, 2, 3], [(2, 1), (2, 1), (2, 1)]) == [2, 1, 3]

def test_chain_reverse():
    assert topo_sort([1, 2, 3, 4], [(4, 3), (3, 2), (2, 1)]) == [4, 3, 2, 1]

def test_lexicographically_smallest_not_dfs():
    assert topo_sort([1, 2, 3, 5], [(5, 1)]) == [2, 3, 5, 1]

def test_diamond():
    assert topo_sort(["a", "b", "c", "d"], [("a", "b"), ("a", "c"), ("b", "d"), ("c", "d")]) == ["a", "b", "c", "d"]

def test_greedy_smallest_rule():
    # 1 is blocked by 9, so 2 and 3 go first
    assert topo_sort([1, 2, 3, 9], [(9, 1)]) == [2, 3, 9, 1]

def test_cycle_hidden_in_larger_graph():
    edges = [("a", "b"), ("b", "c"), ("c", "d"), ("d", "b"), ("a", "e")]
    assert _raises(lambda: topo_sort(list("abcde"), edges))

def test_unknown_node_even_with_cycle():
    assert _raises(lambda: topo_sort(["a", "b"], [("a", "b"), ("b", "q")]))

def test_disconnected_components():
    assert topo_sort(list("abcdef"), [("f", "a"), ("e", "b")]) == ["c", "d", "e", "b", "f", "a"]

def test_large_chain():
    n = 3000
    nodes = list(range(n))
    edges = [(i + 1, i) for i in range(n - 1)]
    assert topo_sort(nodes, edges) == list(range(n - 1, -1, -1))

def test_does_not_mutate_inputs():
    nodes = [2, 1]; edges = [(2, 1)]
    topo_sort(nodes, edges)
    assert nodes == [2, 1] and edges == [(2, 1)]

def test_lists_as_edges():
    assert topo_sort([1, 2], [[2, 1]]) == [2, 1]
