import heapq


def shortest_path(edges, src, dst):
    adj = {}
    for u, v, w in edges:
        if isinstance(w, bool) or not isinstance(w, int) or w <= 0:
            raise ValueError("bad weight")
        adj.setdefault(u, []).append((v, w))
        adj.setdefault(v, []).append((u, w))
    if src not in adj or dst not in adj:
        raise ValueError("unknown node")
    # distances from dst
    dist = {dst: 0}
    heap = [(0, dst)]
    while heap:
        d, u = heapq.heappop(heap)
        if d > dist.get(u, float("inf")):
            continue
        for v, w in adj[u]:
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                heapq.heappush(heap, (nd, v))
    if src not in dist:
        return None
    path = [src]
    cur = src
    while cur != dst:
        best = None
        for v, w in adj[cur]:
            if v in dist and dist[v] + w == dist[cur] and v != cur:
                if best is None or v < best:
                    best = v
        path.append(best)
        cur = best
    return (dist[src], path)
