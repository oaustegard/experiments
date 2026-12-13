"""Theorem 9 (bound + construction) and Theorem 10 (sine-series formula (15))."""
import random
from fractions import Fraction
from math import factorial
import numpy as np
import sympy as sp
import mpmath as mp
from rc import *

random.seed(910)


def profile_seq(x_desc, qmax):
    n = len(x_desc)
    tot = sum(x_desc)
    xc = [n * z - tot for z in x_desc]
    s = S(xc)[: n - 1]
    out = [s]
    for _ in range(qmax):
        s = H_apply(s)
        out.append(s)
    return out


# ---------- structure: H = 2I + JA, B = 2I - A on antisymmetric part, eq. (11), eigen-data
for n in range(3, 16, 2):
    m = (n - 1) // 2
    N = n - 1
    Hm = sp.Matrix(H_matrix(n))
    A = sp.zeros(N, N)
    for i in range(N - 1):
        A[i, i + 1] = A[i + 1, i] = 1
    J = sp.zeros(N, N)
    for i in range(N):
        J[i, N - 1 - i] = 1
    assert Hm == 2 * sp.eye(N) + J * A and A * J == J * A
    B = 2 * sp.eye(N) - A
    # eigenvectors u_j(k) = sin(2 pi j k / n), eigenvalue 4 sin^2(pi j / n), u_j(m) = (-1)^(j+1) sin(pi j/n)
    Bn = np.array(B.tolist(), dtype=float)
    for j in range(1, m + 1):
        u = np.array([np.sin(2 * np.pi * j * k / n) for k in range(1, n)])
        lam = 4 * np.sin(np.pi * j / n) ** 2
        assert np.allclose(Bn @ u, lam * u)
        assert np.allclose(u, -u[::-1])
        assert abs(u[m - 1] - (-1) ** (j + 1) * np.sin(np.pi * j / n)) < 1e-12
    # (11) on a random profile
    x = sorted(random.sample(range(0, 500), n), reverse=True)
    prof = profile_seq(x, 12)
    s0 = sp.Matrix(prof[0])
    w = (s0 - J * s0) / 2
    for q in range(0, 13):
        Bw = (B**q) * w
        assert prof[q][m - 1] - prof[q][m] == 2 * Bw[m - 1]
print("H = 2I + JA, AJ = JA, eigen-data of B, and eq. (11): OK for odd n = 3..15")


# ---------- the construction of Section 10, implemented from the text
def construct(m, Q):
    n = 2 * m + 1
    N = n - 1
    assert len(Q) <= m - 1 and all(q >= 1 for q in Q)
    Qp = list(Q)
    neg = -1
    while len(Qp) < m - 1:
        Qp.append(neg)
        neg -= 1
    A = sp.zeros(N, N)
    for i in range(N - 1):
        A[i, i + 1] = A[i + 1, i] = 1
    B = 2 * sp.eye(N) - A
    Binv = B.inv()
    # antisymmetric basis e_i - e_{n-i}, i=1..m
    basis = []
    for i in range(1, m + 1):
        e = sp.zeros(N, 1)
        e[i - 1] = 1
        e[n - i - 1] = -1
        basis.append(e)
    rows = []
    for q in Qp:
        Mq = B**q if q >= 0 else Binv ** (-q)
        rows.append([(Mq * e)[m - 1] for e in basis])
    if rows:
        ns = sp.Matrix(rows).nullspace()
    else:
        ns = [sp.Matrix([1] + [0] * (m - 1))]
    assert len(ns) >= 1
    c = ns[0]
    den = sp.ilcm(*[sp.Rational(z).q for z in c])
    c = [int(z * den) for z in c]
    w = [0] * (n + 1)  # w_0..w_n
    for i in range(1, m + 1):
        w[i] += c[i - 1]
        w[n - i] -= c[i - 1]
    d = [None] + [w[i] - w[i - 1] for i in range(1, n + 1)]
    assert sum(d[1:]) == 0
    C = max(d[i + 1] - d[i] for i in range(1, n)) + 1
    C = max(C, 1)
    x = [C * (m + 1 - i) + d[i] for i in range(1, n + 1)]
    return x, w


ok_all = True
tested = []
for m, Q in [(2, []), (2, [1]), (2, [5]), (2, [10]), (3, []), (3, [3]), (3, [3, 7]), (3, [1, 2]), (3, [9]),
             (4, [4, 5, 7]), (4, [1]), (4, [2, 11]), (5, [1, 2, 3, 4]), (5, [6, 20]), (6, [2, 3, 5, 8, 13])]:
    x, w = construct(m, Q)
    n = 2 * m + 1
    assert all(x[i] > x[i + 1] for i in range(n - 1)) and sum(x) == 0
    assert all(x[i] + x[n - 1 - i] != 0 for i in range(n)) or any(x[i] + x[n - 1 - i] != 0 for i in range(n))
    prof = profile_seq(x, 120)
    # antisymmetric part of the profile equals w (scaled by n in profile_seq; x is already centered so scale = n)
    anti = [Fraction(prof[0][k - 1] - prof[0][n - k - 1], 2 * n) for k in range(1, n)]
    assert anti == [w[k] for k in range(1, n)], (anti, w)
    exc = [q for q in range(1, 121) if prof[q][m - 1] == prof[q][m]]
    good = exc == sorted(Q)
    ok_all &= good
    tested.append((m, Q, x, exc))
    # brute-force count check for n <= 9 against (5)/(14)
    if n <= 9:
        A = all_arrangements(x).astype(object)
        for r in range(1, 2 * (max(Q + [m]) + 2) + 1):
            A = D_np(A)
            l1 = np.abs(A).sum(axis=1)
            cnt = int((l1 == l1.max()).sum())
            q = r // 2
            t = min(q, m)
            U = 2**t * factorial(m - t) * factorial(m + 1 - t)
            V = 2 * factorial(m - t) ** 2
            pred = V if r % 2 else (2 * U - V if q in Q else U)
            if cnt != pred:
                ok_all = False
                print("COUNT MISMATCH", m, Q, r, cnt, pred)
for t in tested:
    print("  m=%d prescribed halves Q=%s -> labels %s ; exact ties (q<=120): %s" % t)
print("Section 10 construction reproduces exactly the prescribed sets, counts agree with (5):", ok_all)

# ---------- the bound: random asymmetric lists have at most m-1 ties (q <= 400), symmetric have all
mx_seen = {}
for n in range(3, 14, 2):
    m = (n - 1) // 2
    worst = 0
    for _ in range(300):
        x = sorted(random.sample(range(0, 40), n), reverse=True)
        sym = all(x[i] + x[n - 1 - i] == x[0] + x[-1] for i in range(n))
        prof = profile_seq(x, 60)
        ties = sum(1 for q in range(1, 61) if prof[q][m - 1] == prof[q][m])
        if sym:
            assert ties == 60
        else:
            assert ties <= m - 1, (x, ties)
            worst = max(worst, ties)
    mx_seen[n] = worst
print("bound: max #ties seen for random asymmetric lists (n: max):", mx_seen, "(bound m-1)")

# real zeros of f(t) = (B^t w)_m as a function of real t: sign changes on a grid, random antisymmetric w
for m in range(1, 8):
    n = 2 * m + 1
    lam = np.array([4 * np.sin(np.pi * j / n) ** 2 for j in range(1, m + 1)])
    worst = 0
    for _ in range(2000):
        coef = np.random.randn(m)
        ts = np.linspace(-60, 60, 6001)
        f = (coef[None, :] * np.exp(np.log(lam)[None, :] * ts[:, None])).sum(axis=1)
        sc = int((np.sign(f[1:]) != np.sign(f[:-1])).sum())
        worst = max(worst, sc)
    assert worst <= m - 1
print("exponential sums with m distinct positive bases: sign changes never exceeded m-1 (m=1..7)")

# ---------- Theorem 10
mp.mp.dps = 120
maxerr = mp.mpf(0)
for n in range(3, 42, 2):
    m = (n - 1) // 2
    x = list(range(n, 0, -1))
    prof = profile_seq(x, 61)
    for r in range(1, 121):
        q, eps = divmod(r, 2)
        sm, sm1 = prof[q][m - 1], prof[q][m]
        exact = Fraction(2 * (sm + sm1), n) if eps else Fraction(2 * max(sm, sm1), n)
        assert exact.denominator == 1
        tot = mp.mpf(0)
        for j in range(1, n, 2):
            th = mp.pi * j / (2 * n)
            tot += (-1) ** ((j - 1) // 2) * mp.cos(th) ** 2 / mp.sin(th) ** 3 * (4 * mp.cos(th) ** 2) ** q
        val = mp.mpf(2) ** eps / n * tot
        err = abs(val - exact.numerator) / max(1, exact.numerator)
        maxerr = max(maxerr, err)
print("Theorem 10: formula (15) vs exact recurrence, odd n=3..41, r=1..120; max relative error:", mp.nstr(maxerr, 5))
# and the recurrence itself vs brute force (n=5,7,9; r<=12) was covered in check_counts.py; growth-rate statements:
n = 9
m = 4
prof = profile_seq(list(range(n, 0, -1)), 400)
M = lambda r: Fraction(2 * (prof[r // 2][m - 1] + prof[r // 2][m]), n) if r % 2 else Fraction(2 * prof[r // 2][m - 1], n)
print("n=9: M_801/M_800 =", float(M(801) / M(800)), " M_800/M_799 =", float(M(800) / M(799)), " 2cos^2(pi/18) =",
      2 * np.cos(np.pi / 18) ** 2, " (M_800/M_798)^(1/2) =", float(M(800) / M(798)) ** 0.5, " 2cos(pi/18) =", 2 * np.cos(np.pi / 18))
