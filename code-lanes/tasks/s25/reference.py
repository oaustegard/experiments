from collections import Counter


def top_k_frequent(items, k):
    if isinstance(k, bool) or not isinstance(k, int) or k < 0:
        raise ValueError("bad k")
    if k == 0:
        return []
    c = Counter(items)
    ordered = sorted(c, key=lambda v: (-c[v], v))
    return ordered[:k]
