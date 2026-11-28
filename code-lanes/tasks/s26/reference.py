import heapq


def topo_sort(nodes, edges):
    ns = set(nodes)
    succ = {n: set() for n in ns}
    indeg = {n: 0 for n in ns}
    for a, b in edges:
        if a not in ns or b not in ns:
            raise ValueError("unknown node")
        if b not in succ[a]:
            succ[a].add(b)
            indeg[b] += 1
    heap = [n for n in ns if indeg[n] == 0]
    heapq.heapify(heap)
    out = []
    while heap:
        n = heapq.heappop(heap)
        out.append(n)
        for m in succ[n]:
            indeg[m] -= 1
            if indeg[m] == 0:
                heapq.heappush(heap, m)
    if len(out) != len(ns):
        raise ValueError("cycle")
    return out
