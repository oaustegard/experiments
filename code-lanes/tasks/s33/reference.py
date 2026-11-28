def floor_ceil(a, x):
    n = len(a)
    lo, hi = 0, n
    while lo < hi:           # first index with a[i] >= x
        mid = (lo + hi) // 2
        if a[mid] < x:
            lo = mid + 1
        else:
            hi = mid
    first_ge = lo
    ceil = a[first_ge] if first_ge < n else None
    lo, hi = 0, n
    while lo < hi:           # first index with a[i] > x
        mid = (lo + hi) // 2
        if a[mid] <= x:
            lo = mid + 1
        else:
            hi = mid
    floor = a[lo - 1] if lo > 0 else None
    return (floor, ceil)
