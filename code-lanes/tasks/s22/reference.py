def merge_intervals(intervals):
    items = []
    for p in intervals:
        s, e = p[0], p[1]
        if s > e:
            raise ValueError("start > end")
        items.append((s, e))
    items.sort()
    out = []
    for s, e in items:
        if out and s <= out[-1][1]:
            if e > out[-1][1]:
                out[-1] = (out[-1][0], e)
        else:
            out.append((s, e))
    return out
