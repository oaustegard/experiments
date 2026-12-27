"""Large buildings cut into pieces, one for each level of the roof, so that their towers, wings and courtyards stand up straight.

  python3 levels.py cut [I,J ...]     work/levels/I_J.pkl: for each building that shapes.py did not trace, its pieces, or nothing where it has one level
  python3 levels.py use               puts the pieces into work/feat/I_J.pkl after shapes.py use, each with the number of its building ("of") and that building's whole area

Run between shapes.py use and cells.py build. cells.py lays one surface over the roof of a building, and a step in the roof becomes a ramp there; two pieces have a wall between them.
Method: the roof is cut into planes (roofs.py); planes that meet at the same height join, so a gable stays one piece; the borders of the pieces are straightened and put on the
long lines of the building."""
import pickle, sys, time
from multiprocessing import Pool
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
import cv2, numpy as np, shapely
from rasterio import features
from scipy import ndimage as ni
from shapely.geometry import Polygon, shape
from common import *
import cells, grid, region, roofs
from shapes import RES, angle, centre, peaks, rot, roofcells, turned
STEP, LEAST = 1.1, 14.      # metres: a jump that needs a wall; square metres: the smallest piece
def site(poly, others, H, M, Z, th, o):
    """The cells of the survey on this building, in a frame along its walls: the map's outline slides onto the roof and takes in what lies within 3 m, unless a neighbour is nearer."""
    R = rot(th); P0 = (np.array(poly.exterior.coords) - o) @ R.T; pad = 4.; u0, v0 = P0.min(0) - pad; u1, v1 = P0.max(0) + pad; nu, nv = int((u1 - u0) / RES) + 1, int((v1 - v0) / RES) + 1
    U, V = np.meshgrid(u0 + (np.arange(nu) + .5) * RES, v0 + (np.arange(nv) + .5) * RES); xy = np.column_stack([U.ravel(), V.ravel()]) @ R + o; r, c = H.rc(*xy.T); r, c = np.clip(np.round(r).astype(int), 0, H.a.shape[0] - 1), np.clip(np.round(c).astype(int), 0, H.a.shape[1] - 1); m = M[r, c].reshape(nv, nu)
    px = lambda g, s=(0, 0): [np.round(((np.array(q.coords) - o) @ R.T - (u0, v0)) / RES - .5 + s).astype(int) for q in (g.exterior, *g.interiors)]; seed = np.zeros((nv, nu), "u1"); cv2.fillPoly(seed, px(poly), 1)
    k = 9; pm = np.pad(m.astype("f4"), k); ring = cv2.dilate(seed, np.ones((9, 9), "u1")) - seed; best = (-9., 0, 0); ns, nr = max(seed.sum(), 1), max(ring.sum(), 1)
    for a in range(-k, k + 1, 1):
        for b in range(-k, k + 1, 1):
            w = pm[k + a:k + a + nv, k + b:k + b + nu]; s = float((w * seed).sum() / ns - .7 * (w * ring).sum() / nr) - .012 * np.hypot(a, b)
            if s > best[0]: best = (s, a, b)
    _, a, b = best; S = ni.shift(seed, (a, b), order=0).astype(bool); d = ni.distance_transform_edt(~S) * RES; own = d < 3.2
    if others:
        z = np.zeros((nv, nu), "u1")
        for g in others: cv2.fillPoly(z, px(g, (b, a)), 1)
        if z.any(): own &= d <= ni.distance_transform_edt(z == 0) * RES
    q = np.ones((5, 5), "u1"); B = cv2.morphologyEx(cv2.morphologyEx((m & own).astype("u1"), cv2.MORPH_CLOSE, q), cv2.MORPH_OPEN, q).astype(bool) & own; return R, u0, v0, B, S, np.nan_to_num(Z.a[r, c]).reshape(nv, nu)
def cut(poly, others, H, M, Z):
    """Pieces of a building as polygons, or None where one piece is enough or the survey does not show the building."""
    o = np.array(poly.centroid.coords[0]); th = turned(poly, H, M, o); R, u0, v0, B, S, z = site(poly, others, H, M, Z, th, o)
    if (B & S).sum() < .6 * S.sum(): return None
    lab, n = ni.label(B); size = np.bincount(lab.ravel(), minlength=n + 1) * RES ** 2; size[0] = 0; B = size[lab] > LEAST
    if not B.any(): return None
    z = cv2.medianBlur(np.where(B, z, z[tuple(ni.distance_transform_edt(~B, return_distances=False, return_indices=True))]).astype("f4"), 5).astype("f8")
    P, E = roofs.local_planes(z, B, 3); lab, pl = roofs.grow(z, B, P, E, .3, .05, int(6 / RES ** 2))
    if not len(pl): return None
    pl = np.array(pl); lab = roofs.relax(z, B, np.where(B, lab, -1).astype("i4"), pl, 60, .06); idx = ni.distance_transform_edt(lab < 0, return_distances=False, return_indices=True); lab = np.where(B, lab[tuple(idx)], -1); rr, cc = np.mgrid[:z.shape[0], :z.shape[1]]; top = np.where(lab >= 0, pl[lab, 0] * cc + pl[lab, 1] * rr + pl[lab, 2], 0)
    # planes that meet without a step are one piece; what is too small goes to the neighbour with the longest border
    root = list(range(len(pl)))
    def find(i):
        while root[i] != i: root[i] = root[root[i]]; i = root[i]
        return i
    def borders(L):
        out = {}
        for a, b, za, zb in ((L[1:], L[:-1], top[1:], top[:-1]), (L[:, 1:], L[:, :-1], top[:, 1:], top[:, :-1])):
            m = (a != b) & (a >= 0) & (b >= 0)
            for i, j, d in zip(a[m], b[m], np.abs(za - zb)[m]): out.setdefault((min(i, j), max(i, j)), []).append(d)
        return out
    for (i, j), d in borders(lab).items():
        if len(d) * RES > 1.5 and np.median(d) < STEP: root[find(i)] = find(j)
    L = np.array([find(i) for i in range(len(pl))] + [-1])[lab]
    for _ in range(40):
        ids, n = np.unique(L[L >= 0], return_counts=True); thin = {i: cv2.erode((L == i).astype("u1"), np.ones((7, 7), "u1")).any() for i in ids}; bad = [i for i, k in sorted(zip(ids, n), key=lambda q: q[1]) if k * RES ** 2 < LEAST or not thin[i]]
        if not bad or len(ids) < 2: break
        b = {(set(k) - {bad[0]}).pop(): len(d) for k, d in borders(L).items() if bad[0] in k}; L[L == bad[0]] = max(b, key=b.get) if b else -1
    # lines of the building: where many borders lie on one line, the corners near it move onto it
    q = np.pad(L, 1, constant_values=-1); Eu, Ev = (q[1:-1, 1:] != q[1:-1, :-1]).sum(0).astype(float), (q[1:, 1:-1] != q[:-1, 1:-1]).sum(1).astype(float); lu, lv = [np.array([centre(E, k) for k in peaks(E, 3., 4)]) for E in (Eu, Ev)]
    G = [(int(v), shape(g)) for g, v in features.shapes(L.astype("i4"), mask=L >= 0, connectivity=4)]
    if not G: return None
    snap = lambda x, l: x if not len(l) else np.where(np.abs(l[np.abs(x[:, None] - l).argmin(1)] - x) < 2.6, l[np.abs(x[:, None] - l).argmin(1)], x)
    Q = shapely.coverage_simplify([g for _, g in G], 3.2); Q = shapely.transform(Q, lambda p: np.column_stack([snap(p[:, 0], lu), snap(p[:, 1], lv)]) * RES + (u0, v0)); out = []
    for g in Q:
        for p in getattr(g.buffer(0), "geoms", [g.buffer(0)]):
            if p.geom_type != "Polygon" or p.area < LEAST * .8: continue
            p = Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 12]).simplify(.12)
            if p.is_valid and p.area > LEAST * .8: out.append(shapely.transform(p, lambda c: c @ R + o))
    s = sum(p.area for p in out); return out if out and .5 * poly.area < s < 1.7 * poly.area else None
def block(k):
    i, j = k; w = (i * C - 200, j * C - 200, i * C + C + 200, j * C + C + 200); H = grid.Grid(cells.roofed(w), w, .5); M = roofcells(H.a); Z = grid.Grid(cells.surface(w), w, .5); F = pickle.load(open(WORK / "feat" / f"{i}_{j}.pkl", "rb"))["bld"]; F = [f for f in F if "of" not in f[1]] or F; T = shapely.STRtree([g for _, _, g in F]) if F else None; out = {}; bad = 0
    for oid, t, g in F:
        c = g.centroid
        if "parts" in t or g.area < 300 or not (i * C <= c.x < i * C + C and j * C <= c.y < j * C + C): continue
        try: p = cut(g, [F[q][2] for q in T.query(g.buffer(6)) if F[q][0] != oid], H, M, Z)
        except Exception as e: p = None; bad += 1; print("  ", oid, repr(e)[:160], flush=True)
        if p: out[oid] = p
    (WORK / "levels").mkdir(exist_ok=True); pickle.dump(out, open(WORK / "levels" / f"{i}_{j}.pkl", "wb")); return k, len(out), sum(map(len, out.values())), bad
def use():
    A = {}
    for p in (WORK / "levels").glob("*.pkl"): A |= pickle.load(open(p, "rb"))
    n = 0
    for p in (WORK / "feat").glob("*.pkl"):
        F = pickle.load(open(p, "rb")); out = []
        for oid, t, g in F["bld"]:
            if "of" in t: raise SystemExit("run shapes.py use first")
            if oid in A: out += [(f"{oid}#{k}", t | dict(of=oid, whole=g.area), q) for k, q in enumerate(A[oid])]; n += 1
            else: out.append((oid, t, g))
        F["bld"] = out; pickle.dump(F, open(p, "wb"))
    print(len(A), "buildings in", sum(map(len, A.values())), "pieces")
if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    if cmd == "cut":
        K = [tuple(map(int, q.split(","))) for q in a] or region.candidates(); t = time.time(); S = np.zeros(3, int)
        with Pool(int(os.environ.get("JOBS", 4))) as p:
            for k, *n in p.imap_unordered(block, K): S += n; print(k, n, f"{time.time() - t:.0f}s", flush=True) if len(K) < 12 else None
        print(len(K), "blocks:", S[0], "buildings cut into", S[1], "pieces;", S[2], "errors", f"{time.time() - t:.0f}s")
    elif cmd == "use": use()
