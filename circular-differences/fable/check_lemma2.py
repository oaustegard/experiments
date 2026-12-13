"""Lemma 2, inequality (2), monotonicity of b_h+b_{2k-h}, iteration (3), Section 2 table."""
import random
from fractions import Fraction
from itertools import combinations
from rc import *

random.seed(12345)


def b(vs, j):  # sum of j smallest
    return sum(sorted(vs)[:j])


viol = 0
tests = 0
# (a) inequality (2) for every k-set A, and Lemma 2 bound, random vectors incl. ties
for n in range(3, 11):
    for trial in range(60 if n <= 8 else 15):
        mode = trial % 3
        if mode == 0:
            v = [random.randint(-50, 50) for _ in range(n)]
        elif mode == 1:
            v = [random.randint(0, 3) for _ in range(n)]  # many ties
        else:
            v = [random.randint(-10**6, 10**6) for _ in range(n)]
        v = center(v)
        Lv = L(v)
        Sv = S(v)[: n - 1]
        Hs = H_apply(Sv)
        SL = S(Lv)[: n - 1]
        for k in range(1, n):
            assert SL[k - 1] <= Hs[k - 1], (n, v, k)
            # (2) for every A
            for A in combinations(range(n), k):
                As = set(A)
                h = len({(i - 1) % n for i in As} & {(i + 1) % n for i in As})
                lhs = sum(Lv[i] for i in A)
                rhs = 2 * Sv[k - 1] if k <= n - 1 else 0
                rhs = 2 * sum(sorted(v, reverse=True)[:k]) - b(v, h) - b(v, 2 * k - h)
                tests += 1
                if lhs > rhs:
                    viol += 1
                # h=k only for a parity class with n even, k=n/2
                if h == k:
                    assert n % 2 == 0 and k == n // 2 and len({i % 2 for i in A}) == 1
                else:
                    assert h <= k - 1
            # monotonicity of b_h + b_{2k-h} in h
            vals = [b(v, h) + b(v, 2 * k - h) for h in range(max(0, 2 * k - n), k + 1)]
            assert all(vals[i] >= vals[i + 1] for i in range(len(vals) - 1))
            if len(set(v)) == n:
                assert all(vals[i] > vals[i + 1] for i in range(len(vals) - 1))
print("inequality (2): tests", tests, "violations", viol)

# (b) attainment on the rank cycle, order preservation (signed), iteration (3) equality
for n in range(3, 31):
    rc = rank_cycle(n)
    pos = {r: i for i, r in enumerate(rc)}
    for trial in range(20):
        if trial % 2 == 0:
            x = sorted(random.sample(range(-1000, 1000), n), reverse=True)
        else:
            x = sorted([random.randint(0, 4) for _ in range(n)], reverse=True)  # ties
        x = center(x)
        strict = len(set(x)) == n
        v = [x[r - 1] for r in rc]
        s = S(x)[: n - 1]
        for q in range(1, 13):
            v = L(v)
            s = H_apply(s)
            assert S(v)[: n - 1] == s, (n, x, q)
            inrank = [v[pos[r]] for r in range(1, n + 1)]
            assert all(inrank[i] >= inrank[i + 1] for i in range(n - 1)), (n, x, q)
            if strict:
                assert all(inrank[i] > inrank[i + 1] for i in range(n - 1)), (n, x, q)
print("rank-cycle attainment, signed order preservation, S(L^q x*) = H^q S(x): OK for n=3..30, q<=12")

# (c) Section 2 example
n = 9
rc = rank_cycle(n)
print("rank cycle n=9:", rc)
pos = {r: i for i, r in enumerate(rc)}
x = list(range(9, 0, -1))
v = [x[r - 1] for r in rc]
for q in (1, 2):
    v = L(v)
    row = [v[pos[r]] for r in range(1, 10)]
    print("L^%d in rank order:" % q, row, "abs sum", sum(abs(z) for z in row))

# (d) neighbor multisets of top-k ranks on the rank cycle
for n in range(3, 40):
    rc = rank_cycle(n)
    nb = {}
    for i, r in enumerate(rc):
        nb[r] = (rc[i - 1], rc[(i + 1) % n])
    assert sorted(nb[1]) == [n - 1, n]
    for i in range(2, n + 1):
        if 2 * i < n:
            assert sorted(nb[i]) == [n - i, n + 2 - i], (n, i, nb[i])
    # reversal symmetry
    for r in range(1, n + 1):
        assert sorted(n + 1 - z for z in nb[r]) == sorted(nb[n + 1 - r])
print("neighbor description and rank-reversal symmetry: OK n=3..39")
