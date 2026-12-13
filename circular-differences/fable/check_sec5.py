"""Sections 5-6 internals: C_k sizes, uniqueness/shape of A, eq. (7), support (8); F_k convexity spot-check."""
import random
from math import factorial
from itertools import permutations
import numpy as np
import sympy as sp
from rc import *

random.seed(56)

# ---- (7) and (8)
for n in range(3, 20, 2):
    m = (n - 1) // 2
    rc = rank_cycle(n)
    pos = {r: i for i, r in enumerate(rc)}
    Hm = sp.Matrix(H_matrix(n))
    for k in (m, m + 1):
        ind = [0] * n
        for r in range(1, k + 1):
            ind[pos[r]] = 1
        # top-k positions form a block under shift by two
        A = {pos[r] for r in range(1, k + 1)}
        assert len(A & {(i + 2) % n for i in A}) == k - 1
        c = ind
        Hq = sp.eye(n - 1)
        for q in range(1, m + 4):
            c = L(c)
            Hq = Hq * Hm
            cr = [c[pos[r]] for r in range(1, n + 1)]
            row = list(Hq[k - 1, :])
            assert [cr[i] - cr[i + 1] for i in range(n - 1)] == row, (n, k, q)
            t = min(q, m)
            supp = {i for i in range(1, n) if row[i - 1] != 0}
            pred = {i for i in range(1, n) if (i - k) % 2 == 0 and abs(2 * i - (2 * m + 1)) <= 2 * t + 1}
            assert supp == pred, (n, k, q, supp, pred)
print("eq. (7) c_i - c_{i+1} = (H^q)_{ki} and support formula (8): OK for odd n = 3..19, q <= m+3")

# ---- C_m, C_{m+1}: sizes U_q, intersection V_q, shape of A (brute force, labelled then mod rotation)
for n, lab in ((5, [9, 7, 4, 3, 0]), (7, [30, 22, 21, 13, 8, 2, 0]), (7, [7, 6, 5, 4, 3, 2, 1]), (9, [41, 33, 30, 22, 17, 11, 6, 5, 0])):
    m = (n - 1) // 2
    tot = sum(lab)
    xc = [n * z - tot for z in lab]
    Aall = all_arrangements(xc)
    s = S(xc)[: n - 1]
    LA = Aall
    for q in range(1, m + 3):
        LA = L_np(LA)
        s = H_apply(s)
        srt = np.cumsum(-np.sort(-LA, axis=1), axis=1)
        t = min(q, m)
        U = 2**t * factorial(m - t) * factorial(m + 1 - t)
        V = 2 * factorial(m - t) ** 2
        Cm = srt[:, m - 1] == s[m - 1]
        Cm1 = srt[:, m] == s[m]
        assert int(Cm.sum()) == U and int(Cm1.sum()) == U and int((Cm & Cm1).sum()) == V, (n, q)
        # for members of C_k: top-k label positions form a x2-block and are the unique maximizing k-set
        for k, mask in ((m, Cm), (m + 1, Cm1)):
            rows = np.nonzero(mask)[0][:200]
            for ri in rows:
                a = Aall[ri]
                v = LA[ri]
                top = set(np.argsort(-a)[:k].tolist())
                assert len(top & {(i + 2) % n for i in top}) == k - 1
                assert int(sum(v[i] for i in top)) == s[k - 1]
                kth = np.sort(v)[::-1]
                assert kth[k - 1] > kth[k]  # unique maximizing k-set
    print("n=%d labels %s: |C_m| = |C_{m+1}| = U_q, |C_m ∩ C_{m+1}| = V_q for q = 1..%d; block shape of A confirmed" % (n, lab, m + 2))


# ---- F_k(v) = max_pi S_k(|D(pi v)|): midpoint convexity and Schur-convexity spot checks
def F(v, k):
    n = len(v)
    best = None
    for p in permutations(range(1, n)):
        w = [v[0]] + [v[i] for i in p]
        d = sorted((abs(w[(i + 1) % n] - w[i]) for i in range(n)), reverse=True)
        val = sum(d[:k])
        best = val if best is None or val > best else best
    return best


bad = 0
for n in (4, 5, 6):
    for _ in range(60):
        u = [random.uniform(-1, 1) for _ in range(n)]
        v = [random.uniform(-1, 1) for _ in range(n)]
        mid = [(a + b) / 2 for a, b in zip(u, v)]
        for k in range(1, n + 1):
            if F(mid, k) > (F(u, k) + F(v, k)) / 2 + 1e-12:
                bad += 1
        # T-transform: w majorized by u
        i, j = random.sample(range(n), 2)
        lam = random.random()
        w = list(u)
        w[i], w[j] = lam * u[i] + (1 - lam) * u[j], lam * u[j] + (1 - lam) * u[i]
        for k in range(1, n + 1):
            if F(w, k) > F(u, k) + 1e-12:
                bad += 1
print("F_k midpoint-convexity / Schur-convexity violations:", bad)
