"""Proposition 6 (value + characterization of maximizers), Theorem 7 (min K, uniqueness),
Section 12 curvature table, 'original odd construction'."""
import random
from math import factorial
import numpy as np
from rc import *

random.seed(4242)


def K_all(labels):
    A = all_arrangements(list(labels))
    K = np.abs(D_np(D_np(A))).sum(axis=1)
    return A, K


print("shape sanity n=10:", all_arrangements(list(range(10))).shape)

# ---- Section 12 table + Theorem 7 for consecutive labels
for n in range(3, 11):
    A, K = K_all(range(1, n + 1))
    mx, mn = int(K.max()), int(K.min())
    cmx, cmn = int((K == mx).sum()), int((K == mn).sum())
    m = n // 2
    if n % 2 == 0:
        pmx, pc = n * n, factorial(m - 1) * factorial(m)
    else:
        pmx, pc = n * n - 3, 2 * (2 * m - 1) * factorial(m - 1) ** 2
    pmn = 6 if n == 3 else 8
    pcn = 4 if n == 4 else 2
    status = (mx, cmx, mn, cmn) == (pmx, pc, pmn, pcn)
    print("n=%2d  maxK=%4d (#%6d)  minK=%2d (#%d)  matches paper: %s" % (n, mx, cmx, mn, cmn, status))
    if n >= 5:
        # the claimed unique minimizer: 1, evens increasing, remaining odds decreasing
        tour = [1] + list(range(2, n + 1, 2)) + [z for z in range(n, 1, -1) if z % 2 == 1]
        mins = A[K == mn]
        canon = set()
        for row in mins:
            row = list(row)
            i = row.index(1)
            canon.add(tuple(row[i:] + row[:i]))
        rev = [tour[0]] + tour[1:][::-1]
        assert canon == {tuple(tour), tuple(rev)}, (n, canon, tour)
print("Theorem 7: unique minimizing tour (up to reversal/rotation) confirmed for n = 5..10")

# ---- Proposition 6 for random distinct labels, odd and even n
def prop6_set(x):
    """x sorted descending, n odd. Returns set of canonical tours described in Prop. 6."""
    n = len(x)
    m = (n - 1) // 2
    hi, med, lo = x[:m], x[m], x[m + 1:]
    d_hi, d_lo = x[m - 1] - x[m], x[m] - x[m + 1]
    delta = min(d_hi, d_lo)
    closest = set()
    if d_hi == delta:
        closest.add(x[m - 1])
    if d_lo == delta:
        closest.add(x[m + 1])
    out = set()
    from itertools import permutations
    for ph in permutations(hi[1:]):
        H = [hi[0]] + list(ph)
        for pl in permutations(lo):
            cyc = []
            for a, b in zip(H, pl):
                cyc += [a, b]
            # insert the median into each edge incident to a closest label
            for i in range(2 * m):
                u, v = cyc[i], cyc[(i + 1) % (2 * m)]
                if u in closest or v in closest:
                    t = cyc[: i + 1] + [med] + cyc[i + 1:]
                    j = t.index(x[0])
                    out.add(tuple(t[j:] + t[:j]))
    return out


bad = 0
for n in (3, 5, 7, 9):
    m = (n - 1) // 2
    for trial in range(8 if n < 9 else 3):
        x = sorted(random.sample(range(0, 60), n), reverse=True)
        if trial == 0:
            x = list(range(n, 0, -1))  # tie case
        if trial == 1:  # force a tie between the two central gaps
            x = sorted(random.sample(range(0, 60), n), reverse=True)
            x[m + 1] = 2 * x[m] - x[m - 1]
            x = sorted(set(x), reverse=True)
            if len(x) != n or 2 * x[m] != x[m - 1] + x[m + 1]:
                x = list(range(n, 0, -1))
        A, K = K_all(x)  # first label pinned = x[0] = max
        Y = [None] + x
        Bm = sum(Y[i] - Y[n + 1 - i] for i in range(1, m + 1))
        delta = min(Y[m] - Y[m + 1], Y[m + 1] - Y[m + 2])
        if int(K.max()) != 4 * Bm - 2 * delta:
            bad += 1
            print("VALUE MISMATCH", x)
        got = {tuple(r) for r in A[K == K.max()].tolist()}
        if got != prop6_set(x):
            bad += 1
            print("SET MISMATCH", x, len(got), len(prop6_set(x)))
for n in (4, 6, 8):
    m = n // 2
    for trial in range(5):
        x = sorted(random.sample(range(0, 60), n), reverse=True)
        A, K = K_all(x)
        Y = [None] + x
        Bm = sum(Y[i] - Y[n + 1 - i] for i in range(1, m + 1))
        assert int(K.max()) == 4 * Bm
        assert int((K == K.max()).sum()) == factorial(m) * factorial(m - 1)
print("Proposition 6: value and exact maximizer set, mismatches:", bad)

# ---- 'original odd construction'
for n in range(3, 30, 2):
    m = (n - 1) // 2
    alt = []
    for i in range(1, m + 1):
        alt += [i, m + 1 + i]
    t = [1, m + 1] + alt[1:]
    assert sorted(t) == list(range(1, n + 1))
    K = sum(abs(z) for z in Dr(t, 2))
    assert K == n * n - 3, (n, K)
    if n == 9:
        print("n=9 construction", t, "K =", K)
print("odd construction attains n^2-3 for odd n = 3..29")
