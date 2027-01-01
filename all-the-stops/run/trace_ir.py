"""Trace sound through the church and write web/acoustics.json.

Stochastic ray tracing: each ray leaves a random point of the organ case, loses energy per octave band at every
surface and in the air, and is counted whenever it passes through a 1 m sphere round a listener. Rays that have only
been mirrored so far give the discrete early reflections; everything else gives the energy decay per band.
Organ source halves (x<0, x>0) are kept apart, so the page can build a true-stereo response (2 in, 2 out).
Usage: python3 run/trace_ir.py [rays]
"""
import json, math, sys, time
from pathlib import Path
import numpy as np
from numba import njit, prange

BANDS = [125, 250, 500, 1000, 2000, 4000, 8000]
#             125    250    500    1k     2k     4k     8k
ABSORB = np.array([
    [0.085, 0.08, 0.095, 0.105, 0.115, 0.13, 0.15],   # 0 floor: stone flags, with the pews' share of wood
    [0.085, 0.085, 0.090, 0.095, 0.105, 0.12, 0.14],  # 1 walls: limewashed plaster on stone, with windows
    [0.085, 0.080, 0.082, 0.086, 0.095, 0.11, 0.13],  # 2 vault: plaster
    [0.030, 0.03, 0.035, 0.04, 0.05, 0.06, 0.08],     # 3 columns: dressed stone
    [0.180, 0.15, 0.12, 0.10, 0.10, 0.11, 0.12],      # 4 gallery: wood
    [0.220, 0.20, 0.18, 0.17, 0.17, 0.18, 0.20]])     # 5 west wall: behind and around the organ case
ABSORB[:5] *= np.array([1.22, 1.20, 1.14, 1.08, 1.04, 1.0, 1.0])            # fitted: about 4 s in the middle of the compass
SCATTER = np.array([
    [0.35, 0.42, 0.52, 0.60, 0.65, 0.70, 0.70],       # pews
    [0.22, 0.25, 0.28, 0.32, 0.36, 0.40, 0.45],       # pilasters, windows
    [0.24, 0.27, 0.32, 0.36, 0.40, 0.45, 0.50],       # ribs
    [0.12, 0.12, 0.13, 0.15, 0.18, 0.20, 0.22],
    [0.25, 0.28, 0.32, 0.35, 0.38, 0.40, 0.40],
    [0.42, 0.48, 0.56, 0.62, 0.66, 0.70, 0.70]])
AIR = np.array([0.0001, 0.0003, 0.0006, 0.0011, 0.0024, 0.0065, 0.0190])   # energy, per metre (12 C, 70 %)
C = 338.0
LISTEN = np.array([[0.6, 1.3, 17.0], [0.0, 5.4, 3.2]])
NAMES = ["nave", "bench"]
R = np.array([1.0, 0.6])
TMAX, DT = 6.0, 0.01
NB = int(TMAX / DT)
MAXE = 400000

@njit
def hit(px, py, pz, dx, dy, dz):
    """Nearest surface: (distance, nx, ny, nz, material)."""
    best = 1e9; nx = ny = nz = 0.0; m = -1; e = 1e-6
    if dy < 0:                                          # floor
        t = -py / dy
        if t > e and t < best: best, nx, ny, nz, m = t, 0., 1., 0., 0
    if dz < 0:
        t = -pz / dz
        if t > e and t < best: best, nx, ny, nz, m = t, 0., 0., 1., 5
    elif dz > 0:
        t = (44 - pz) / dz
        if t > e and t < best: best, nx, ny, nz, m = t, 0., 0., -1., 1
    if dx != 0:
        for s in (-1., 1.):
            t = (s * 11 - px) / dx                       # aisle wall
            if t > e and t < best: best, nx, ny, nz, m = t, -s, 0., 0., 1
            t = (s * 6.5 - px) / dx                      # clerestory above the arcade
            if t > e and t < best and py + t * dy >= 7 and py + t * dy <= 10.001:
                best, nx, ny, nz, m = t, -s, 0., 0., 1
    if dy != 0:
        t = (7 - py) / dy                                # aisle ceiling
        if t > e and t < best and abs(px + t * dx) > 6.5: best, nx, ny, nz, m = t, 0., -1., 0., 2
        t = (4.2 - py) / dy                              # gallery
        if t > e and t < best and abs(px + t * dx) < 6.5 and pz + t * dz < 5.5:
            best, nx, ny, nz, m = t, 0., (1. if py > 4.2 else -1.), 0., 4
    a = dx * dx + dy * dy                                # barrel vault
    if a > 1e-12:
        b = px * dx + (py - 10) * dy; c = px * px + (py - 10) ** 2 - 42.25
        q = b * b - a * c
        if q > 0:
            t = (-b + math.sqrt(q)) / a
            y = py + t * dy
            if t > e and t < best and y > 10: best, nx, ny, nz, m = t, -(px + t * dx) / 6.5, -(y - 10) / 6.5, 0., 2
    a = dx * dx + dz * dz                                # columns
    if a > 1e-12:
        for s in (-6.5, 6.5):
            for k in range(1, 8):
                ox = px - s; oz = pz - 5.5 * k
                b = ox * dx + oz * dz; c = ox * ox + oz * oz - 0.25
                q = b * b - a * c
                if q > 0 and b < 0:
                    t = (-b - math.sqrt(q)) / a
                    if t > e and t < best and py + t * dy < 7:
                        best, nx, ny, nz, m = t, (ox + t * dx) / .5, 0., (oz + t * dz) / .5, 3
    return best, nx, ny, nz, m

@njit(parallel=True)
def trace(n, chunks, absorb, scatter, air, listen, rad):
    nb = air.size
    H = np.zeros((chunks, 2, 2, 2, nb, NB))              # listener, source half, ear, band, time: scattered energy
    per = n // chunks
    EV = np.zeros((chunks, 6000, 6 + nb)); NE = np.zeros(chunks, np.int64)
    for c in prange(chunks):
        np.random.seed(1000 + c)
        en = np.empty(nb)
        for _ in range(per):
            px = np.random.uniform(-4, 4); py = np.random.uniform(6, 12); pz = np.random.uniform(.8, 1.6)
            while px * px + max(0., py - 10) ** 2 > 40: px = np.random.uniform(-4, 4)
            src = 0 if px < 0 else 1
            # open pipe mouths in a case: radiates into the church, a little directional
            while True:
                z = np.random.uniform(-1, 1); ph = np.random.uniform(0, 2 * math.pi); r = math.sqrt(1 - z * z)
                if np.random.random() < (0.35 + 0.65 * max(0., z)): break
            dx, dy, dz = r * math.cos(ph), r * math.sin(ph), z
            en[:] = 1.0; dist = 0.0; spec = 1.0
            order = 0
            while dist < TMAX * C:
                t, nx, ny, nz, m = hit(px, py, pz, dx, dy, dz)
                if m < 0: break
                for L in range(2):
                    vx, vy, vz = listen[L, 0] - px, listen[L, 1] - py, listen[L, 2] - pz
                    b = vx * dx + vy * dy + vz * dz
                    if b > 0 and b < t:
                        d2 = vx * vx + vy * vy + vz * vz - b * b
                        R2 = rad[L] ** 2
                        if d2 < R2:
                            chord = 2 * math.sqrt(R2 - d2) / (4 / 3 * math.pi * rad[L] ** 3)   # energy density
                            D = dist + b; T = D / C
                            lat = -dx                    # sound arriving from +x (travelling -x) is on the right
                            k = int(T / DT)
                            if k < NB:
                                if order == 0 or (spec > 0.5 and T < 0.13):
                                    if NE[c] < 6000:
                                        q = NE[c]; NE[c] += 1
                                        EV[c, q, 0] = L; EV[c, q, 1] = src; EV[c, q, 2] = T; EV[c, q, 3] = lat
                                        EV[c, q, 4] = dz; EV[c, q, 5] = order
                                        for i in range(nb): EV[c, q, 6 + i] = en[i] * chord * math.exp(-air[i] * D)
                                else:
                                    for i in range(nb):
                                        w = en[i] * chord * math.exp(-air[i] * D)
                                        H[c, L, src, 0, i, k] += w * (0.5 - 0.32 * lat)
                                        H[c, L, src, 1, i, k] += w * (0.5 + 0.32 * lat)
                px += t * dx; py += t * dy; pz += t * dz; dist += t; order += 1
                for i in range(nb): en[i] *= 1 - absorb[m, i]
                if en[2] < 1e-9: break
                dn = dx * nx + dy * ny + dz * nz
                # one scattering decision for all bands at the 1 kHz probability, band weights keep the energy right
                s = scatter[m, 2]
                if np.random.random() < s:
                    for i in range(nb): en[i] *= scatter[m, i] / s
                    u = np.random.random(); ph = np.random.uniform(0, 2 * math.pi)
                    z = np.random.uniform(-1, 1); r = math.sqrt(1 - z * z)
                    dx, dy, dz = nx + r * math.cos(ph), ny + r * math.sin(ph), nz + z       # Lambert
                    l = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
                    dx /= l; dy /= l; dz /= l
                    spec = 0.0
                else:
                    for i in range(nb): en[i] *= (1 - scatter[m, i]) / (1 - s)
                    dx -= 2 * dn * nx; dy -= 2 * dn * ny; dz -= 2 * dn * nz
                px += nx * 1e-5; py += ny * 1e-5; pz += nz * 1e-5
    return H, EV, NE

def rt(e, lo=-5, hi=-35):
    edc = np.cumsum(e[::-1])[::-1]; db = 10 * np.log10(edc / edc[0] + 1e-30)
    i = np.where((db < lo) & (db > hi))[0]; t = i * DT
    return -60 / np.polyfit(t, db[i], 1)[0]

def main():
    n = int(float(sys.argv[1])) if len(sys.argv) > 1 else 400000
    t0 = time.time()
    H, EV, NE = trace(n, 64, ABSORB, SCATTER, AIR, LISTEN, R)
    H = H.sum(0) / (n / 2); ev = np.concatenate([EV[c, :NE[c]] for c in range(64)]); ev[:, 6:] /= n / 2
    print(f"{n} rays, {time.time() - t0:.1f} s, {len(ev)} mirrored arrivals")
    out = dict(bands=BANDS, binSeconds=DT, rays=n, seats={})
    for L, name in enumerate(NAMES):
        seat = dict(sources=[])
        for s in range(2):
            E = ev[(ev[:, 0] == L) & (ev[:, 1] == s)]
            direct = E[E[:, 5] == 0]; E = E[E[:, 5] > 0]
            d = direct[:, 6:].sum(0); td = np.average(direct[:, 2], weights=direct[:, 9])
            # Cluster the mirrored arrivals by time and direction into reflections
            key = np.stack([np.round(E[:, 2] / 0.0012), np.round(E[:, 3] / 0.35), np.sign(E[:, 4])], 1).astype(int)
            _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
            K = inv.max() + 1; w = E[:, 9]
            en = np.stack([np.bincount(inv, E[:, 6 + b], K) for b in range(7)], 1)
            tt = np.bincount(inv, E[:, 2] * w, K) / np.bincount(inv, w, K); la = np.bincount(inv, E[:, 3] * w, K) / np.bincount(inv, w, K)
            top = np.argsort(-en[:, 3])[:70]; rest = np.setdiff1d(np.arange(K), top)
            late = H[L, s].copy()
            for j in rest:
                k = int(tt[j] / DT); late[0, :, k] += en[j] * (.5 - .32 * la[j]); late[1, :, k] += en[j] * (.5 + .32 * la[j])
            tot = late.sum(0); T = [rt(tot[b]) for b in range(7)]
            print(name, "LR"[s], "direct %.4f s" % td, "RT60", " ".join(f"{b}:{x:.2f}" for b, x in zip(BANDS, T)))
            t = np.arange(NB) * DT
            dd, m = d[3], tot[3]; e80 = dd + en[top, 3][tt[top] < td + .08].sum() + m[t < td + .08].sum(); al = dd + en[top, 3].sum() + m.sum()
            print("   direct/reverberant %.1f dB, C80 %.1f dB" % (10 * np.log10(dd / (al - dd)), 10 * np.log10(e80 / (al - e80))))
            # late curves in dB re direct at 1 kHz: smoothed more and more as time goes on, one point per step
            lv = []
            for ear in range(2):
                rows = []
                for b in range(7):
                    x = late[ear, b] / dd; c = np.concatenate([[0], np.cumsum(x)]); row = []
                    for tc in GRID:
                        h = max(DT / 2, 0.10 * max(0, tc - .05)); a, z = max(0, (tc - h) / DT), min(NB, (tc + h) / DT)
                        v = (np.interp(z, range(NB + 1), c) - np.interp(a, range(NB + 1), c)) / max(1e-9, (z - a) * DT)
                        row.append(round(float(10 * np.log10(max(v, 1e-12))), 1))
                    rows.append(row)
                lv.append(rows)
            o = np.sort(top)
            o = o[np.argsort(tt[o])]
            seat["sources"].append(dict(direct=[round(float(td), 5)] + [round(float(x), 4) for x in d / dd],
                early=[[round(float(tt[j] - td), 5), round(float(la[j]), 2)] + [round(float(10 * np.log10(x / dd + 1e-9)), 1) for x in en[j]] for j in o if tt[j] > td],
                late=lv, rt60=[round(float(x), 2) for x in T]))
        out["seats"][name] = seat
    out["grid"] = [round(float(g), 4) for g in GRID]
    p = Path(__file__).resolve().parent.parent / "web" / "acoustics.json"
    p.write_text(json.dumps(out, separators=(",", ":"))); print(p, p.stat().st_size, "bytes")

GRID = np.concatenate([np.arange(.005, .2, .01), np.geomspace(.2, 5.6, 40)])
if __name__ == "__main__": main()
