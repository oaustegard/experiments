# topo_sort

Write `topo_sort(nodes, edges)`.

`nodes` is a list of mutually comparable, hashable values (duplicates in the list are treated as one node). `edges` is a list of `(a, b)` pairs meaning `a` must come before `b`. Return a list containing every node exactly once, such that for every edge `a` appears before `b`.

When several nodes could come next, always choose the smallest one. (So the result is the lexicographically smallest valid order.)

Errors, all `ValueError`:
- an edge mentions a node that is not in `nodes`;
- the graph has a cycle (a self-edge `(x, x)` is a cycle).

Duplicate edges are allowed and harmless. Empty `nodes` returns `[]`.

Examples:
```
topo_sort(["a", "b", "c"], [("c", "a")])             # ["b", "c", "a"]
topo_sort([3, 1, 2, 4], [(3, 1), (4, 2)])            # [3, 1, 4, 2]
topo_sort(["x", "y"], [("x", "y"), ("y", "x")])      # raises ValueError
```
