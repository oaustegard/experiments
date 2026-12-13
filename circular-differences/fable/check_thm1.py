"""Lemma 3 (formula (4)) and Theorem 1 by brute force; the 'Extension' remark; F_k convexity spot-check."""
import random
import sys
from itertools import permutations
import numpy as np
from rc import *

random.seed(2718)


def lemma3_formula(y, k):
    """y sorted descending, formula (4)."""
    n = len(y)
    Y = [None] + list(y)  # 1-indexed
    B = lambda j: sum(Y[i] - Y[n + 1 - i] for i in range(1, j + 1))
    if k % 2 == 1:
        j = (k - 1) // 2
        return 2 * B(j) + Y[j + 1] - Y[n - j]
    j = k // 2
    if k == n:
        return 2 * B(j)
    return 2 * B(j) - min(Y[j] - Y[j + 1], Y[n - j] - Y[n - j + 1])


def perms_first_fixed(vals):
    """All orderings with element index 0 pinned (handles ties: enumerates index permutations)."""
    n = len(vals)
    idx = np.array(list(permutations(range(1, n))), dtype=np.int64)
    idx = np.concatenate([np.zeros((idx.shape[0], 1), dtype=np.int64), idx], axis=1)
    return np.array(vals, dtype=np.int64)[idx]


def topk_profiles(A):
    """Rows: cumulative sums of |entries| sorted descending."""
    return np.cumsum(-np.sort(-np.abs(A), axis=1), axis=1)


# ---- Lemma 3
cnt = 0
for n in range(3, 9):
    for trial in range(30 if n <= 7 else 8):
        if trial % 3 == 0:
            y = sorted([random.randint(0, 3) for _ in range(n)], reverse=True)
        elif trial % 3 == 1:
            y = sorted([random.randint(-30, 30) for _ in range(n)], reverse=True)
        else:
            y = sorted(random.sample(range(-10**4, 10**4), n), reverse=True)
        P = perms_first_fixed(y)
        prof = topk_profiles(D_np(P))
        mx = prof.max(axis=0)
        st = np.array([star(y)], dtype=np.int64)
        pst = topk_profiles(D_np(st))[0]
        for k in range(1, n + 1):
            f = lemma3_formula(y, k)
            assert mx[k - 1] == f == pst[k - 1], (n, y, k, mx[k - 1], f, pst[k - 1])
            cnt += 1
print("Lemma 3: formula (4) = brute-force max = rank-cycle value in", cnt, "cases (n=3..8, ties included)")

# ---- Theorem 1 (all k, r = 1..RMAX) for assorted label multisets
RMAX = 14
NMAX = int(sys.argv[1]) if len(sys.argv) > 1 else 9
cases = 0
for n in range(3, NMAX + 1):
    lists = []
    lists.append(list(range(n, 0, -1)))
    lists.append(sorted([i**3 - 5 * i for i in range(n)], reverse=True))
    lists.append(sorted([i // 2 for i in range(n)], reverse=True))
    lists.append(sorted([1 if i < n // 3 else 0 for i in range(n)], reverse=True))
    ntr = 6 if n <= 8 else 2
    for _ in range(ntr):
        lists.append(sorted([random.randint(-40, 40) for _ in range(n)], reverse=True))
        lists.append(sorted([random.randint(0, 2) for _ in range(n)], reverse=True))
        lists.append(sorted([int(1.9**random.randint(0, 14)) for _ in range(n)], reverse=True))
    for y in lists:
        P = perms_first_fixed(y)
        st = np.array([star(y)], dtype=np.int64)
        A, Bst = P, st
        # signed profiles of L^q a vs L^q x* (eq. (3)) checked alongside
        LA, LS = P * n - sum(y), st * n - sum(y)  # centered, scaled by n
        for r in range(1, RMAX + 1):
            A = D_np(A)
            Bst = D_np(Bst)
            assert np.all(topk_profiles(A) <= topk_profiles(Bst)[0][None, :]), (n, y, r)
            if r % 2 == 0:
                LA, LS = L_np(LA), L_np(LS)
                sp = np.cumsum(-np.sort(-LA, axis=1), axis=1)
                ss = np.cumsum(-np.sort(-LS, axis=1), axis=1)[0]
                assert np.all(sp <= ss[None, :]), ("signed", n, y, r)
        cases += 1
print("Theorem 1 + signed (3): no violation; label multisets tested:", cases, "n = 3..%d, r <= %d" % (NMAX, RMAX))

# ---- Extension: P(L) and D P(L), nonnegative coefficients
ext = 0
for n in range(3, 9):
    for _ in range(4):
        y = sorted([random.randint(-20, 20) for _ in range(n)], reverse=True)
        coef = [random.randint(0, 3) for _ in range(5)]
        P = perms_first_fixed(y)
        st = np.array([star(y)], dtype=np.int64)

        def PL(X):
            out = np.zeros_like(X)
            Z = X.copy()
            for c in coef:
                out = out + c * Z
                Z = L_np(Z)
            return out

        # note: with c0 != 0, P(L)a is not centered; compare signed profiles after centering (scale by n)
        A, Bs = PL(P * n - sum(y)), PL(st * n - sum(y))
        assert np.all(np.cumsum(-np.sort(-A, axis=1), axis=1) <= np.cumsum(-np.sort(-Bs, axis=1), axis=1)[0][None, :])
        assert np.all(topk_profiles(D_np(A)) <= topk_profiles(D_np(Bs))[0][None, :])
        ext += 1
print("Extension P(L), D P(L): no violation in", ext, "random cases")

# ---- a negative-coefficient polynomial should be able to break it (sanity that the test has teeth)
broke = False
for n in range(5, 9):
    for _ in range(40):
        y = sorted(random.sample(range(-30, 30), n), reverse=True)
        P = perms_first_fixed(y)
        st = np.array([star(y)], dtype=np.int64)
        f = lambda X: L_np(L_np(X)) - 3 * L_np(X)
        A, Bs = f(P * n - sum(y)), f(st * n - sum(y))
        if not np.all(topk_profiles(A) <= topk_profiles(Bs)[0][None, :]):
            broke = True
print("sanity: P(L) = L^2 - 3L violates the inequality somewhere:", broke)
