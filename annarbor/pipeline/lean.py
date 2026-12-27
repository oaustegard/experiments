"""How far things that stand up lean in each year's photograph, at every building.

  python3 lean.py YEAR ... [I,J ...]     work/lean/YEAR.npz: for each building its shift against the survey and the lean around it

A photograph laid flat on the ground shows a roof of height h shifted by h L, where L points away from the spot below the aircraft and grows with the distance from it.
For each building the outline is slid over the photo, and the edges below it are scored for every shift. One building alone is easily fooled by a shadow or a driveway, so
the lean is fitted to all the buildings around: the shift b + h L, with b a small error of the map, that together lies on the strongest edges. Every picture is made of frames of one camera
at the height UP, so within a frame L = (p - c) / UP with c the point below the camera: the lean of two houses 100 m apart differs by 3 to 5 cm a metre. Tall roofs weigh most."""
import pickle, sys, time
from multiprocessing import Pool
import cv2, numpy as np, shapely
from numba import njit, prange
from scipy.spatial import cKDTree
from photos import *
from shapes import edges
STEP, REACH = .25, 9.       # metres between the shifts that are tried, and the largest
UP = {"2015Color": 2150., "2018Color": 2270., "2020Color": 3300., "2023Color": 3250., "2024Color": 3250., "2025Color": 3250., "2026Color": 3550.}      # height of the camera, fitted to the tall roofs of the campus
K = int(round(REACH / STEP)); NK = 2 * K + 1
@njit(cache=True)
def slide(gx, gy, P, Nm, A, q):
    """Mean strength of the edges along an outline, for every shift; gx and gy are the slopes of the picture in pixels, A takes metres to pixels, q is the height of each point as a share of the height the shift is for."""
    H, W = gx.shape; out = np.zeros((NK, NK), "f4"); n = len(P)
    for a in range(NK):
        for b in range(NK):
            dx, dy = (b - K) * STEP, (a - K) * STEP; ux, uy = A[0, 0] * dx + A[0, 1] * dy, A[1, 0] * dx + A[1, 1] * dy; s = 0.
            for i in range(n):
                c, r = int(P[i, 0] + ux * q[i] + .5), int(P[i, 1] + uy * q[i] + .5)
                if 0 <= c < W and 0 <= r < H: s += abs(gx[r, c] * Nm[i, 0] + gy[r, c] * Nm[i, 1])
            out[a, b] = s / n
    return out
def slopes(a):
    """Slopes of the logarithm of the brightness at half the resolution, so that an edge in shade counts like one in the sun. Very strong edges are held back."""
    g = np.log(cv2.GaussianBlur(a.astype("f4").mean(2), (0, 0), 1.6)[::2, ::2] + 12); gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0) / 8, cv2.Sobel(g, cv2.CV_32F, 0, 1) / 8; m = np.hypot(gx, gy); k = 1 / np.maximum(1, m / .12); return gx * k, gy * k
def score(year, b):
    if b["T"] is not None: E = edges(b["T"]); P, h, n = np.vstack([e[0] for e in E]), np.concatenate([e[1] for e in E]), np.vstack([np.repeat(e[2][None], len(e[0]), 0) for e in E])
    else: P, h, n = level(b)
    if len(P) > 240: k = np.linspace(0, len(P) - 1, 240).astype(int); P, h, n = P[k], h[k], n[k]
    m = REACH * 1.5 + 1; q = Patch(year, (*(P.min(0) - m), *(P.max(0) + m)))
    if not q.ok: return None
    gx, gy = slopes(q.a); n = n @ np.linalg.inv(q.M); n /= np.hypot(*n.T)[:, None]; return slide(gx, gy, q.px(P) / 2, n, q.M / 2, np.clip(h / high(b), .3, 1.5))
def high(b): return b["T"]["parts"][0][2] if b["T"] is not None else b["top"][0][1] if b.get("top") else 3.
def level(b):
    """The edges of the largest level of a building that levels.py cut, and of what lies within 2 m of its height."""
    P, H, Nm = [], [], []
    for g, h in b["top"]:
        if abs(h - high(b)) > 2: continue
        c = np.array(g.exterior.coords)
        for a, q in zip(c[:-1], c[1:]):
            l = np.hypot(*(q - a))
            if l > 1.5: t = np.arange(.3, l - .3, .4)[:, None] / l; P.append(a + (q - a) * t); H.append(np.full(len(t), h)); Nm.append(np.repeat([[(q - a)[1] / l, -(q - a)[0] / l]], len(t), 0))
    return np.vstack(P), np.concatenate(H), np.vstack(Nm)
def tops(B):
    """Heights of the levels of large buildings, from the blocks (cells.py build)."""
    for stem in {b["cell"] for b in B}:
        p = WORK / "cells" / f"{stem}.pkl"; L = {}
        if not p.exists(): continue
        for c in pickle.load(open(p, "rb"))["bld"]:
            if "of" in c["tags"] and c["poly"].area > 40 and c["eave"] - c["zb"] > 3: L.setdefault(c["tags"]["of"], []).append((c["poly"], float(c["eave"] - c["zb"])))
        for b in B:
            if b["cell"] == stem and b["T"] is None and b["id"] in L: b["top"] = sorted(L[b["id"]], key=lambda q: -q[0].area)
@njit(parallel=True, cache=True)
def best(Z, h, w, LX, LY, BX, BY, D):
    """How strong the edges are below all the outlines together, for every lean and map error; Z holds the scores of the buildings around, w their weights, D how much more each of them leans than the middle."""
    n = len(h); F = np.zeros((len(LY), len(LX), len(BY), len(BX)), "f4")
    for i in prange(len(LY)):
        for j in range(len(LX)):
            for a in range(len(BY)):
                for c in range(len(BX)):
                    s = 0.
                    for k in range(n):
                        x, y = (BX[c] + h[k] * (LX[j] + D[k, 0])) / STEP + K, (BY[a] + h[k] * (LY[i] + D[k, 1])) / STEP + K
                        if x < 0 or y < 0 or x >= NK - 1 or y >= NK - 1: continue
                        u, v = int(x), int(y); f, g = x - u, y - v; s += w[k] * ((Z[k, v, u] * (1 - f) + Z[k, v, u + 1] * f) * (1 - g) + (Z[k, v + 1, u] * (1 - f) + Z[k, v + 1, u + 1] * f) * g)
                    F[i, j, a, c] = s
    return F
@njit(cache=True)
def pick(Z, h, w, f, D):
    out = np.zeros(len(f), "f4")
    for m in range(len(f)):
        for k in range(len(h)):
            x, y = (f[m, 2] + h[k] * (f[m, 0] + D[k, 0])) / STEP + K, (f[m, 3] + h[k] * (f[m, 1] + D[k, 1])) / STEP + K
            if 0 <= x < NK - 1 and 0 <= y < NK - 1: u, v = int(x), int(y); a, g = x - u, y - v; out[m] += w[k] * ((Z[k, v, u] * (1 - a) + Z[k, v, u + 1] * a) * (1 - g) + (Z[k, v + 1, u] * (1 - a) + Z[k, v + 1, u + 1] * a) * g)
    return out
def usable(b): return (b["T"] is not None and 25 < b["poly"].area < 3000 and 2 < high(b) < 40) or (bool(b.get("top")) and b["top"][0][0].area > 120 and 5 < high(b) < 60)
def weight(h): return np.sqrt(np.clip(h, 2, 25))
def scores(a):
    year, B = a; return [score(year, b) if usable(b) else None for b in B]
def run(year, cells, near=170., most=60):
    B = buildings(cells); tops(B); t = time.time(); up = UP[year]; f = WORK / "since.pkl"; new = pickle.load(open(f, "rb")) if f.exists() else {}
    for b in B:       # what young.py put there says nothing about the lean
        if b["id"] in new: b["T"] = None; b.pop("top", None)
    order = np.arange(len(B)); parts = np.array_split(order, max(4, len(B) // 150))
    with Pool(4) as p: S = [s for q in p.imap(scores, [(year, [B[i] for i in k]) for k in parts]) for s in q]
    t1 = time.time(); ok = np.array([s is not None for s in S]); Z = np.stack([s for s in S if s is not None]); Z = (Z - Z.mean((1, 2), keepdims=True)) / Z.std((1, 2), keepdims=True); Z = np.clip(Z, -1, 5).astype("f4"); I = order[ok]
    c = np.array([b["poly"].centroid.coords[0] for b in B]); h = np.array([high(b) for b in B]); T = cKDTree(c[I]); LS, BS = np.arange(-.6, .601, .04), np.arange(-.8, .81, .4)
    # nodes every 60 m; buildings take the fit of the nearest node
    node = np.unique(np.round(c / 60).astype(int), axis=0) * 60.; R = np.zeros((len(node), 6), "f4")
    for n, p in enumerate(node):
        d, k = T.query(p, k=min(most, len(I)), distance_upper_bound=near); k = k[np.isfinite(d)]
        if len(k) < 6: R[n] = np.nan; continue
        hh, w = h[I[k]], weight(h[I[k]]); D = (c[I[k]] - p) / up; F = best(Z[k], hh, w, LS, LS, BS, BS, D); i, j, a, e = np.unravel_index(F.argmax(), F.shape); l2, b2 = np.arange(-.04, .041, .01), np.arange(-.3, .31, .1)
        # a finer look around the best, along each of the two directions at once
        F2 = best(Z[k], hh, w, LS[j] + l2, LS[i] + l2, BS[e] + b2, BS[a] + b2, D); i2, j2, a2, e2 = np.unravel_index(F2.argmax(), F2.shape); R[n] = LS[j] + l2[j2], LS[i] + l2[i2], BS[e] + b2[e2], BS[a] + b2[a2], F2.max() / w.sum(), len(k)
    # Where two flight lines meet the lean jumps. Each building therefore picks, among the fits of the nodes around, the one that suits it and its nearest neighbours best
    good = np.isfinite(R[:, 0]); TN = cKDTree(node[good]); RG = R[good].copy(); RG[:, :2] -= node[good] / up; fit = np.zeros((len(B), 6), "f4")
    for n in range(len(B)):
        k = [q for q in T.query(c[n], k=min(10, len(I)))[1]]; q = sorted(set(TN.query_ball_point(c[n], 260)) or {int(TN.query(c[n])[1])}); d = np.hypot(*(c[I[k]] - c[n]).T); hh = h[I[k]]; w = weight(hh) * np.exp(-d / 40); f = RG[q]; v = pick(Z[k], hh, w.astype("f4"), f, c[I[k]] / up); v = v / w.sum() - .0006 * np.hypot(*(node[good][q] - c[n]).T); m = int(np.argmax(v)); fit[n] = f[m]; fit[n, :2] += c[n] / up; fit[n, 4] = v[m]
    (WORK / "lean").mkdir(exist_ok=True); np.savez(WORK / "lean" / f"{year}.npz", id=np.array([b["id"] for b in B]), c=c, h=h, fit=fit, node=node, R=R)
    print(year, len(B), "buildings", ok.sum(), "scored", f"{t1 - t:.0f}s, fitted {len(node)} nodes in {time.time() - t1:.0f}s; lean", np.nanpercentile(np.hypot(R[:, 0], R[:, 1]), [10, 50, 90]).round(2), "score", np.nanpercentile(R[:, 4], [10, 50, 90]).round(2), flush=True); 
if __name__ == "__main__":
    a = sys.argv[1:]; cells = {tuple(map(int, q.split(","))) for q in a if "," in q}
    for y in [q for q in a if "," not in q] or YEARS: run(y, cells)
