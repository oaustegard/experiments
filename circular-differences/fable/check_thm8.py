"""Theorem 8: uniqueness for strictly convex nondecreasing costs; the squared-norm chain."""
import random
import numpy as np
from rc import *

random.seed(808)


def canon(row, top):
    row = list(row)
    i = row.index(top)
    return tuple(row[i:] + row[:i])


costs = {
    "z^2": lambda Z: Z * Z,
    "z^3": lambda Z: Z * Z * Z,
    "10^6 z + z^2": lambda Z: 10**6 * Z + Z * Z,
    "z^4": lambda Z: Z**4,
}

bad = 0
tot = 0
for n in range(3, 10):
    lists = [list(range(n, 0, -1))]
    for _ in range(6 if n <= 8 else 2):
        lists.append(sorted(random.sample(range(0, 40), n), reverse=True))
    for x in lists:
        A0 = all_arrangements(x).astype(object) if n <= 7 else all_arrangements(x)
        st = star(x)
        expect = {canon(st, x[0]), canon(st[::-1], x[0])}
        assert len(expect) == 2
        A = A0
        rmax = 10 if n <= 7 else 6
        for r in range(1, rmax + 1):
            A = D_np(A)
            Z = np.abs(A)
            for name, phi in costs.items():
                if n > 7 and name in ("z^4",):
                    continue  # int64 headroom
                if n > 7 and name == "z^3" and r > 4:
                    continue
                c = phi(Z).sum(axis=1)
                mx = c.max()
                rows = A0[np.nonzero(c == mx)[0]]
                got = {canon(rw, x[0]) for rw in rows.tolist()}
                tot += 1
                if got != expect:
                    bad += 1
                    print("MISMATCH", n, x, r, name, len(got))
print("Theorem 8: cost/order/list combinations tested:", tot, "| not exactly {x*, reverse}:", bad)

# ---- the chain in the proof: ||D^r a||^2 = <a, L^r a> <= sum_k (x_k - x_{k+1}) S_k(L^r a) <= ... (centered, scaled by n)
viol = 0
checks = 0
alltight_counts = set()
for n in range(3, 9):
    for trial in range(5):
        x = sorted(random.sample(range(0, 40), n), reverse=True)
        tot_x = sum(x)
        A = all_arrangements(x).astype(object)
        Ac = A * n - tot_x  # centered * n
        xc = [n * z - tot_x for z in x]
        gaps = np.array([xc[k] - xc[k + 1] for k in range(n - 1)], dtype=object)
        st = np.array([star(xc)], dtype=object)
        LA, LS, DA = Ac, st, Ac
        for r in range(1, 7):
            LA, LS, DA = L_np(LA), L_np(LS), D_np(DA)
            lhs = (DA * DA).sum(axis=1)
            mid0 = (Ac * LA).sum(axis=1)
            assert np.all(lhs == mid0)
            prof = np.cumsum(-np.sort(-LA.astype(np.int64), axis=1), axis=1)[:, : n - 1].astype(object)
            profs = np.cumsum(-np.sort(-LS.astype(np.int64), axis=1), axis=1)[:, : n - 1].astype(object)[0]
            mid = (prof * gaps[None, :]).sum(axis=1)
            rhs = int((profs * gaps).sum())
            checks += len(lhs)
            viol += int((mid0 > mid).sum()) + int((mid > rhs).sum())
            # arrangements whose whole profile at power r is tight
            tight = np.all(prof == profs[None, :], axis=1)
            alltight_counts.add(int(tight.sum()))
            # and those attaining the squared norm max are exactly the all-tight ones
            assert set(np.nonzero(lhs == lhs.max())[0]) == set(np.nonzero(tight)[0])
print("squared-norm chain: checks", checks, "violations", viol, "| #arrangements with full profile tight at power r:", alltight_counts)

# ---- not claimed, for scope: with repeated labels uniqueness can fail (expected)
x = [2, 1, 1, 0, 0]
A = all_arrangements(x)
Z = np.abs(D_np(A))
c = (Z * Z).sum(axis=1)
distinct = {canon(r, 2) for r in A[c == c.max()].tolist()}
print("repeated labels", x, ": distinct l2-maximizing sequences (r=1):", len(distinct), "(theorem assumes distinct labels)")
