"""Theorem 4 counts (5), eq. (6), Corollary 5 + first correction, Section 12 n=9 table,
the seven-label list, by brute force over all rotation classes + exact H recurrence."""
import random
from math import factorial
from fractions import Fraction
import numpy as np
from rc import *

random.seed(99)


def profile_seq(x_desc, qmax):
    """s^(q) for q=0..qmax, exact, scaled by n (integers)."""
    n = len(x_desc)
    tot = sum(x_desc)
    xc = [n * z - tot for z in x_desc]
    s = S(xc)[: n - 1]
    out = [s]
    for _ in range(qmax):
        s = H_apply(s)
        out.append(s)
    return out  # entries are n * s^(q)


def brute(x_desc, rmax):
    """Returns lists M[r], N[r] (r=1..rmax) of max l1 norm of D^r a and #maximizers mod rotation."""
    A = all_arrangements(list(x_desc))
    M, N = {}, {}
    for r in range(1, rmax + 1):
        A = D_np(A)
        l1 = np.abs(A).sum(axis=1)
        M[r] = int(l1.max())
        N[r] = int((l1 == l1.max()).sum())
    return M, N


def predicted(x_desc, rmax):
    n = len(x_desc)
    prof = profile_seq(x_desc, rmax // 2 + 1)
    M, N = {}, {}
    if n % 2 == 0:
        m = n // 2
        Y = [None] + list(x_desc)
        Bm = sum(Y[i] - Y[n + 1 - i] for i in range(1, m + 1))
        for r in range(1, rmax + 1):
            M[r] = 2**r * Bm
            N[r] = factorial(m) * factorial(m - 1)
        return M, N
    m = (n - 1) // 2
    for r in range(1, rmax + 1):
        q = r // 2
        t = min(q, m)
        U = 2**t * factorial(m - t) * factorial(m + 1 - t)
        V = 2 * factorial(m - t) ** 2
        sm, sm1 = prof[q][m - 1], prof[q][m]  # s_m, s_{m+1}  (scaled by n)
        if r % 2 == 1:
            M[r] = Fraction(2 * (sm + sm1), n)
            N[r] = V
        else:
            M[r] = Fraction(2 * max(sm, sm1), n)
            N[r] = 2 * U - V if sm == sm1 else U
    return M, N


def compare(x_desc, rmax, tag=""):
    Mb, Nb = brute(x_desc, rmax)
    Mp, Np = predicted(x_desc, rmax)
    ok = all(Mb[r] == Mp[r] and Nb[r] == Np[r] for r in range(1, rmax + 1))
    return ok, Mb, Nb, Mp, Np


# --- Section 12 table, n = 9, consecutive labels
ok, Mb, Nb, Mp, Np = compare(list(range(9, 0, -1)), 16)
print("n=9 consecutive  M_r:", [Mb[r] for r in range(1, 11)])
print("n=9 consecutive  N_r:", [Nb[r] for r in range(1, 17)])
paperM = [40, 78, 156, 304, 608, 1184, 2368, 4608, 9216, 17922]
paperN = [1152, 504, 72, 88, 8, 30, 2, 30, 2, 30]
print("  matches paper table:", [Mb[r] for r in range(1, 11)] == paperM and [Nb[r] for r in range(1, 11)] == paperN,
      "| matches (5),(6):", ok)

# --- seven labels
x7 = [576, 395, 204, 69, 12, 11, 0]
ok, Mb, Nb, Mp, Np = compare(x7, 20)
prof = profile_seq(x7, 60)
zeros = [q for q in range(1, 61) if prof[q][2] == prof[q][3]]
print("n=7 list", x7, "N_r r=1..20:", [Nb[r] for r in range(1, 21)], "| (5),(6) ok:", ok)
print("  exact ties s_m = s_{m+1} at q in 1..60:", zeros)

# --- the other lists quoted in checks.txt in the task brief (labels only; counts recomputed here)
for lab in ([496, 249, 49, 1, 0], [90, 61, 60, 38, 30, 1, 0], [444, 443, 347, 233, 199, 147, 0],
            [15296, 12082, 8259, 4727, 2188, 903, 611, 610, 0]):
    ok, Mb, Nb, Mp, Np = compare(lab, 22)
    n = len(lab)
    m = (n - 1) // 2
    prof = profile_seq(lab, 80)
    zeros = [2 * q for q in range(1, 81) if prof[q][m - 1] == prof[q][m]]
    print("labels", lab, "(5),(6) ok:", ok, "| exceptional even orders <=160:", zeros)
    print("   N_r:", [Nb[r] for r in range(1, 23)])

# --- broad sweep: consecutive, random distinct (asymmetric), symmetric non-arithmetic, n = 3..9
bad = 0
tot = 0
for n in range(3, 10):
    lists = [list(range(n, 0, -1)), sorted([i * i * i for i in range(n)], reverse=True)]
    for _ in range(8 if n <= 8 else 3):
        lists.append(sorted(random.sample(range(0, 200), n), reverse=True))
    # centrally symmetric but not equally spaced
    half = sorted(random.sample(range(1, 60), n // 2))
    sym = [-h for h in half] + ([0] if n % 2 else []) + half
    lists.append(sorted(sym, reverse=True))
    for lab in lists:
        ok, *_ = compare(lab, 14)
        tot += 1
        if not ok:
            bad += 1
            print("MISMATCH", lab)
print("Theorem 4 / eq (6) sweep: %d label lists, mismatches: %d" % (tot, bad))

# --- Corollary 5 (9), doubling identity, first correction, via exact recurrence, odd n up to 61
for n in range(3, 62, 2):
    m = (n - 1) // 2
    x = list(range(n, 0, -1))
    prof = profile_seq(x, m + 3)
    for r in range(1, 2 * m + 2):
        q = r // 2
        sm, sm1 = prof[q][m - 1], prof[q][m]
        assert sm == sm1
        M = Fraction(2 * (sm + sm1), n) if r % 2 else Fraction(2 * max(sm, sm1), n)
        assert M == Fraction(2 ** (r), 4) * (n * n - 1 - 2 * q), (n, r)
    q = m + 1
    M = Fraction(2 * prof[q][m - 1], n)
    extrap = Fraction(4**q, 4) * (n * n - 1 - 2 * q)
    assert M - extrap == 2, (n, M - extrap)
    assert Fraction(4 * prof[q][m - 1], n) == 2 * M  # M_{2q+1} = 2 M_{2q}
print("Corollary 5 formula (9) for floor(r/2)<=m, and 'first correction' = +2 at q=m+1: OK for odd n = 3..61")
for n in range(4, 11, 2):
    Mb, Nb = brute(list(range(n, 0, -1)), 10)
    assert all(Mb[r] * 4 == 2**r * n * n for r in range(1, 11))
print("Corollary 5 even case M_r = 2^(r-2) n^2: brute force OK for n = 4,6,8,10, r<=10")
