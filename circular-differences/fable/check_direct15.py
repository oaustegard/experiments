"""Formula (15) against DIRECT evaluation: ||D^r x*||_1 on the rank cycle with exact integers
(no recurrence involved), odd n = 3..41, r = 1..100; plus brute-force max for n = 5, 7, 9 (r <= 12)."""
import mpmath as mp
import numpy as np
from rc import *

mp.mp.dps = 110


def f15(n, r):
    q, eps = divmod(r, 2)
    tot = mp.mpf(0)
    for j in range(1, n, 2):
        th = mp.pi * j / (2 * n)
        tot += (-1) ** ((j - 1) // 2) * mp.cos(th) ** 2 / mp.sin(th) ** 3 * (4 * mp.cos(th) ** 2) ** q
    return mp.mpf(2) ** eps / n * tot


worst = mp.mpf(0)
for n in range(3, 42, 2):
    v = star(list(range(n, 0, -1)))
    for r in range(1, 101):
        v = D(v)
        direct = sum(abs(z) for z in v)
        worst = max(worst, abs(f15(n, r) - direct) / direct)
print("(15) vs direct ||D^r x*||_1, odd n=3..41, r=1..100: max relative error", mp.nstr(worst, 5))

for n in (5, 7, 9):
    A = all_arrangements(list(range(n, 0, -1)))
    for r in range(1, 13):
        A = D_np(A)
        mx = int(np.abs(A).sum(axis=1).max())
        assert abs(f15(n, r) - mx) < mp.mpf(10) ** (-80), (n, r)
print("(15) vs brute-force maximum over all arrangements, n=5,7,9, r=1..12: equal")
# sanity: for even n the formula is not claimed; and M_10 for n=9
print("n=9, r=10:", mp.nstr(f15(9, 10), 30))
