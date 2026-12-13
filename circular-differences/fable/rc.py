"""Independent helpers for refereeing 'One circular order for every finite difference'.
Written from the paper's definitions only (Section 1-2); nothing from the authors' code.
"""
from fractions import Fraction
from itertools import permutations
import numpy as np


def rank_cycle(n):
    """Sequence of ranks (1..n, 1 = largest label) read along the cycle of Section 1."""
    adj = {i: [] for i in range(1, n + 1)}

    def add(u, v):
        adj[u].append(v)
        adj[v].append(u)

    add(1, n)
    i = 1
    while 2 * i < n:  # 1 <= i < n/2
        add(i, n - i)
        add(i + 1, n + 1 - i)
        i += 1
    if n % 2 == 0:
        m = n // 2
        add(m, m + 1)
    assert all(len(v) == 2 for v in adj.values()), adj
    seq = [1, adj[1][0]]
    while len(seq) < n:
        a, b = adj[seq[-1]]
        seq.append(b if a == seq[-2] else a)
    assert sorted(seq) == list(range(1, n + 1))
    assert seq[0] in adj[seq[-1]]
    return seq


def star(x_sorted_desc):
    """Labels read along the rank cycle; x_sorted_desc[0] is the largest."""
    n = len(x_sorted_desc)
    return [x_sorted_desc[r - 1] for r in rank_cycle(n)]


def D(a):
    n = len(a)
    return [a[(i + 1) % n] - a[i] for i in range(n)]


def L(a):
    n = len(a)
    return [2 * a[i] - a[i - 1] - a[(i + 1) % n] for i in range(n)]


def Dr(a, r):
    for _ in range(r):
        a = D(a)
    return a


def Lq(a, q):
    for _ in range(q):
        a = L(a)
    return a


def S(v):
    """Profile (S_1..S_n) of sums of the k largest coordinates."""
    out, t = [], 0
    for z in sorted(v, reverse=True):
        t += z
        out.append(t)
    return out


def center(x):
    n = len(x)
    mu = Fraction(sum(x), n)
    return [Fraction(z) - mu for z in x]


def H_apply(s):
    """s = (s_1..s_{n-1}) profile; returns H s per equation (1)."""
    n = len(s) + 1
    e = [0] + list(s) + [0]
    out = []
    for k in range(1, n):
        if 2 * k == n:
            out.append(4 * e[k])
        else:
            out.append(2 * e[k] + e[n - k - 1] + e[n - k + 1])
    return out


def H_matrix(n):
    M = [[0] * (n - 1) for _ in range(n - 1)]
    for k in range(1, n):
        if 2 * k == n:
            M[k - 1][k - 1] += 4
        else:
            M[k - 1][k - 1] += 2
            for j in (n - k - 1, n - k + 1):
                if 1 <= j <= n - 1:
                    M[k - 1][j - 1] += 1
    return M


def all_arrangements(labels):
    """All circular orders modulo rotation (both orientations kept): first label pinned.
    Returns int64 array (count, n). Labels must be distinct for this to enumerate classes once."""
    n = len(labels)
    first = labels[0]
    rest = labels[1:]
    arr = np.array(list(permutations(rest)), dtype=np.int64)
    return np.concatenate([np.full((arr.shape[0], 1), first, dtype=np.int64), arr], axis=1)


def D_np(A):
    return np.roll(A, -1, axis=1) - A


def L_np(A):
    return 2 * A - np.roll(A, 1, axis=1) - np.roll(A, -1, axis=1)
