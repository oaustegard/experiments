# shortest_path

Write `shortest_path(edges, src, dst)` for an undirected weighted graph.

`edges` is a list of `(u, v, w)` with string nodes and `w` a positive int. Parallel edges are allowed (the cheapest one counts). Return `(distance, path)` where `path` is a list of nodes from `src` to `dst` inclusive with the minimum total weight.

- If several paths share the minimum weight, return the lexicographically smallest one, comparing the node lists element by element (as Python lists compare).
- `src == dst` returns `(0, [src])`, provided the node appears in `edges`.
- If `dst` is unreachable, return `None`.
- Raise `ValueError` if `src` or `dst` appears in no edge, or if any weight is not a positive int (bool is invalid).
- Self-edges `(u, u, w)` are allowed and never useful.

Examples:
```
E = [("a","b",1), ("b","d",1), ("a","c",1), ("c","d",1), ("a","d",5)]
shortest_path(E, "a", "d")      # (2, ["a", "b", "d"])   (a-b-d ties a-c-d; b < c)
shortest_path(E, "d", "a")      # (2, ["d", "b", "a"])
shortest_path([("a","b",2), ("c","d",1)], "a", "d")   # None
```
