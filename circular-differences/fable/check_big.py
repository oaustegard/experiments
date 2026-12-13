"""Beyond n=9: (a) adversarial hill-climbing against Theorem 1 for n=10..18;
(b) one exhaustive n=11 run of counts (5) on an asymmetric list with 4 prescribed ties."""
import random
import sys
from math import factorial
from itertools import permutations, islice
import numpy as np
from rc import *

random.seed(1357)
rng = np.random.default_rng(1357)


def prof_abs(a, r):
    v = np.array(a, dtype=object)
    for _ in range(r):
        v = np.roll(v, -1) - v
    z = sorted((abs(int(t)) for t in v), reverse=True)
    out, tot = [], 0
    for t in z:
        tot += t
        out.append(tot)
    return out


viol = 0
runs = 0
gaps = []
for n in range(10, 19):
    for trial in range(6):
        if trial % 3 == 0:
            x = sorted(random.sample(range(0, 10 * n), n), reverse=True)
        elif trial % 3 == 1:
            x = sorted([random.randint(0, 3) for _ in range(n)], reverse=True)
        else:
            x = sorted([int(1.6 ** random.randint(0, 20)) for _ in range(n)], reverse=True)
        st = star(x)
        for r in (1, 2, 3, 4, 5, 8):
            target = prof_abs(st, r)
            for k in sorted({1, 2, n // 2, n // 2 + 1, n - 1, n}):
                # hill-climb S_k(|D^r a|) by transpositions from random starts
                best_overall = -1
                for restart in range(3):
                    a = x[:]
                    random.shuffle(a)
                    cur = prof_abs(a, r)[k - 1]
                    improved = True
                    while improved:
                        improved = False
                        for i in range(n):
                            for j in range(i + 1, n):
                                a[i], a[j] = a[j], a[i]
                                val = prof_abs(a, r)[k - 1]
                                if val > cur:
                                    cur = val
                                    improved = True
                                else:
                                    a[i], a[j] = a[j], a[i]
                    best_overall = max(best_overall, cur)
                runs += 1
                if best_overall > target[k - 1]:
                    viol += 1
                    print("VIOLATION", n, x, r, k, best_overall, target[k - 1])
                gaps.append(best_overall == target[k - 1])
print("hill-climbing vs Theorem 1 (n=10..18): runs", runs, "violations", viol,
      "| local search reached the bound in %.0f%% of runs" % (100 * sum(gaps) / len(gaps)))

if len(sys.argv) > 1 and sys.argv[1] == "n11":
    lab = [69, 46, 34, 22, 10, -2, -14, -26, -38, -50, -51]  # from the Section 10 construction, ties at q = 1,2,3,4
    n, m = 11, 5
    RMAX = 14
    best = [None] * (RMAX + 1)
    cnt = [0] * (RMAX + 1)
    it = permutations(lab[1:])
    CH = 362880
    while True:
        chunk = list(islice(it, CH))
        if not chunk:
            break
        A = np.empty((len(chunk), n), dtype=np.int64)
        A[:, 0] = lab[0]
        A[:, 1:] = np.array(chunk, dtype=np.int64)
        for r in range(1, RMAX + 1):
            A = np.roll(A, -1, axis=1) - A
            l1 = np.abs(A).sum(axis=1)
            mx = int(l1.max())
            c = int((l1 == mx).sum())
            if best[r] is None or mx > best[r]:
                best[r], cnt[r] = mx, c
            elif mx == best[r]:
                cnt[r] += c
    tot = sum(lab)
    xc = [n * z - tot for z in lab]
    s = S(xc)[: n - 1]
    prof = [s]
    for _ in range(RMAX):
        s = H_apply(s)
        prof.append(s)
    ok = True
    for r in range(1, RMAX + 1):
        q = r // 2
        t = min(q, m)
        U = 2**t * factorial(m - t) * factorial(m + 1 - t)
        V = 2 * factorial(m - t) ** 2
        sm, sm1 = prof[q][m - 1], prof[q][m]
        if r % 2:
            predM, predN = 2 * (sm + sm1), V
        else:
            predM, predN = 2 * max(sm, sm1), (2 * U - V if sm == sm1 else U)
        ok &= (best[r] * n == predM and cnt[r] == predN)
    print("n=11 asymmetric list", lab)
    print("  N_r, r=1..%d:" % RMAX, cnt[1:])
    print("  matches (5) and (6):", ok)
