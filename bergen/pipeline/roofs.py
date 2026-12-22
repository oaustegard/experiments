"""Real roof shapes: segment the surface model inside each OSM footprint into planes, then mesh roof and walls.

Output work/buildings.pkl: list of dicts with id, tags, footprint, base height, roof mesh (v, f) and wall segments
(x0, y0, x1, y1, ztop0, ztop1, u0, W).
"""
import pickle, sys, time
import numpy as np, triangle, shapely
from multiprocessing import Pool
from numba import njit
from pydelatin import Delatin
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as ni
from shapely.geometry import Polygon, box
import grid, osm, spans
from common import *

@njit(cache=True)
def local_planes(z, m, R):
    """Least-squares plane in a (2R+1)^2 window, ignoring pixels more than 0.7 m from the centre."""
    H, W = z.shape
    P = np.zeros((H, W, 3)); E = np.full((H, W), 9.0)
    for r in range(H):
        for c in range(W):
            if not m[r, c]: continue
            n = sx = sy = sz = sxx = syy = sxy = sxz = syz = szz = 0.0
            for i in range(max(0, r - R), min(H, r + R + 1)):
                for j in range(max(0, c - R), min(W, c + R + 1)):
                    if m[i, j]:
                        d = z[i, j] - z[r, c]
                        if abs(d) < 0.7:
                            x = j - c; y = i - r
                            n += 1; sx += x; sy += y; sz += d; sxx += x*x; syy += y*y; sxy += x*y; sxz += x*d; syz += y*d; szz += d*d
            if n < 8: continue
            A = np.array([[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n + 1e-6]]) + np.eye(3) * 1e-6
            p = np.linalg.solve(A, np.array([sxz, syz, sz]))
            P[r, c] = p
            e = szz - p[0]*sxz - p[1]*syz - p[2]*sz
            E[r, c] = np.sqrt(max(e, 0) / n)
    return P, E

@njit(cache=True)
def grow(z, m, P, E, tol, slope_tol, minpx):
    H, W = z.shape
    lab = np.full((H, W), -1, np.int32)
    order = np.argsort(E.ravel())
    planes = []
    stack = np.empty((H * W, 2), np.int32)
    seen = np.full((H, W), -1, np.int32)
    k = 0
    for o in order:
        r0 = o // W; c0 = o % W
        if not m[r0, c0] or lab[r0, c0] >= 0: continue
        if E[r0, c0] > 0.12: break
        a = P[r0, c0, 0]; b = P[r0, c0, 1]; d = z[r0, c0] + P[r0, c0, 2] - a*c0 - b*r0
        S = np.zeros((3, 3)); T = np.zeros(3); n = 0; nxt = 24
        top = 1; stack[0, 0] = r0; stack[0, 1] = c0; seen[r0, c0] = k; head = 0
        while head < top:
            r = stack[head, 0]; c = stack[head, 1]; head += 1
            if abs(z[r, c] - (a*c + b*r + d)) > tol: continue
            if n > 12 and E[r, c] < 0.12 and np.hypot(P[r, c, 0] - a, P[r, c, 1] - b) > slope_tol: continue
            lab[r, c] = k; n += 1
            v = np.array([float(c), float(r), 1.0])
            for i in range(3):
                T[i] += v[i] * z[r, c]
                for j in range(3): S[i, j] += v[i] * v[j]
            if n == nxt:
                q = np.linalg.solve(S + np.eye(3) * 1e-6, T); a, b, d = q[0], q[1], q[2]; nxt = int(nxt * 1.6)
            for w in range(4):
                i = r + (w == 0) - (w == 1); j = c + (w == 2) - (w == 3)
                if 0 <= i < H and 0 <= j < W and m[i, j] and lab[i, j] < 0 and seen[i, j] != k:
                    seen[i, j] = k; stack[top, 0] = i; stack[top, 1] = j; top += 1
        if n < minpx:
            for i in range(top):
                if lab[stack[i, 0], stack[i, 1]] == k: lab[stack[i, 0], stack[i, 1]] = -2
            continue
        q = np.linalg.solve(S + np.eye(3) * 1e-6, T)
        planes.append((q[0], q[1], q[2])); k += 1
    return lab, planes

@njit(cache=True)
def relax(z, m, lab, pl, iters, lam):
    """Fill gaps and straighten boundaries: each pixel takes the neighbouring plane with the lowest cost."""
    H, W = z.shape
    for it in range(iters):
        ch = 0
        for r in range(H):
            for c in range(W):
                if not m[r, c]: continue
                best = 1e9; bl = lab[r, c]
                for i in range(-1, 2):
                    for j in range(-1, 2):
                        rr = r + i; cc = c + j
                        if rr < 0 or cc < 0 or rr >= H or cc >= W or lab[rr, cc] < 0: continue
                        l = lab[rr, cc]; same = 0; tot = 0
                        for ii in range(-1, 2):
                            for jj in range(-1, 2):
                                q = r + ii; s = c + jj
                                if (ii or jj) and 0 <= q < H and 0 <= s < W and lab[q, s] >= 0:
                                    tot += 1; same += lab[q, s] == l
                        cost = min(abs(z[r, c] - (pl[l, 0]*c + pl[l, 1]*r + pl[l, 2])), 1.5) + lam * (tot - same)
                        if cost < best: best = cost; bl = l
                if bl != lab[r, c]: ch += 1; lab[r, c] = bl
        if ch == 0: break
    return lab

def rdp1(s, z, tol):
    """Indices of a 1D polyline simplified to tol."""
    keep = {0, len(s) - 1}; st = [(0, len(s) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = np.abs(z[a+1:b] - np.interp(s[a+1:b], [s[a], s[b]], [z[a], z[b]]))
        i = int(d.argmax())
        if d[i] > tol: i += a + 1; keep.add(i); st += [(a, i), (i, b)]
    return sorted(keep)

G = {}
def init():
    G["dom"] = grid.load("dom025"); G["dom1"] = grid.load("dom1"); G["dtm"] = grid.load("dtm1"); G["dtmc"] = grid.load("dtm05")

def ground(xy):
    z = G["dtm"].at(xy[:, 0], xy[:, 1])
    return np.maximum(np.nan_to_num(z, nan=1.0), 0.6)

def build(job):
    oid, tags, poly, fine = job
    try:
        return _build(oid, tags, poly, fine)
    except Exception as e:
        return dict(id=oid, err=repr(e)[:200])

def _build(oid, tags, poly, fine):
    poly = shapely.geometry.polygon.orient(poly.simplify(0.12 if fine else 0.35))
    if poly.geom_type != "Polygon" or poly.area < 6: return None
    rings = [np.array(poly.exterior.coords)[:-1]] + [np.array(i.coords)[:-1] for i in poly.interiors if Polygon(i).area > 4]
    poly = Polygon(rings[0], rings[1:])
    g = ground(np.vstack(rings)); zb = float(np.median(g)); zmin = float(g.min())
    ctr = poly.centroid; near = fine and np.hypot(ctr.x - SHARP[0], ctr.y - SHARP[1]) < SHARP[2]
    dg = G["dom"] if fine else G["dom1"]; res = dg.res
    x0, y0, x1, y1 = poly.bounds
    a, b = dg.window(x0 - 1.5, y0 - 1.5, x1 + 1.5, y1 + 1.5)
    a = np.array(a, "f8"); H, W = a.shape
    tr = from_origin(b[0], b[3], res, res)
    inner = poly.buffer(-(0.45 if fine else 0.7))
    m = features.rasterize([inner], (H, W), transform=tr).astype(bool) if not inner.is_empty else np.zeros((H, W), bool)
    m &= np.isfinite(a)
    med = float(np.median(a[m])) - zb if m.sum() > 8 else 0
    lv = 0
    try: lv = float(tags.get("building:levels", 0))
    except ValueError: pass
    if m.sum() < 8 or med < 1.8:
        # not in the survey (or newer than it): flat block from the level count
        h = lv * 3.1 + 1 if lv else (4.0 if poly.area < 60 else 7.0)
        if m.sum() >= 8 and med < 1.0 and not lv: return None
        lab = np.zeros((H, W), np.int32); pl = np.array([[0., 0., zb + h]]); src = "levels"
    else:
        z = ni.median_filter(np.where(m, a, np.nan_to_num(a, nan=zb)), 3)
        z = np.clip(z, zb + 1.5, None); src = "dom"
        P, E = local_planes(z, m, 3 if fine else 1)
        lab, pl = grow(z, m, P, E, 0.22 if fine else 0.35, 0.05 if fine else 0.2, (max(18, int(0.008 * m.sum())) if near else max(40, int(0.02 * m.sum()))) if fine else 4)
        if len(pl) == 0:
            lab = np.where(m, 0, -1).astype(np.int32); pl = [(0., 0., float(np.median(z[m])))]
        pl = np.array(pl); lab = lab.astype(np.int32); lab[~m] = -1
        lab = relax(z, m, lab, pl, 40, (0.03 if near else 0.05) if fine else 0.06)
        pl[:, :2] = np.clip(pl[:, :2], -4 * res, 4 * res)  # spires can be steep, noise cannot
    # extend labels past the eroded mask to the footprint edge
    idx = ni.distance_transform_edt(lab < 0, return_distances=False, return_indices=True)
    lab = lab[idx[0], idx[1]]
    rr, cc = np.mgrid[0:H, 0:W]
    zz = pl[lab, 0] * cc + pl[lab, 1] * rr + pl[lab, 2]
    lo, hi = (np.percentile(a[m], [0, 100]) if m.any() and src == "dom" else (zz.min(), zz.max()))
    zz = np.clip(zz, max(lo - .6, zb + 1.6), hi + .4)
    def zat(p):
        c = np.clip(((p[:, 0] - b[0]) / res - .5), 0, W - 1.001); r = np.clip(((b[3] - p[:, 1]) / res - .5), 0, H - 1.001)
        l = lab[np.round(r).astype(int), np.round(c).astype(int)]
        return np.clip(pl[l, 0] * c + pl[l, 1] * r + pl[l, 2], max(lo - .6, zb + 1.6), hi + .4)
    # boundary vertices with heights, and wall segments
    V, Z, S, walls = [], [], [], []
    step = .25 if fine else 1.0; tol = .1 if fine else .3
    for ring in rings:
        first = len(V)
        for i in range(len(ring)):
            p, q = ring[i], ring[(i + 1) % len(ring)]; L = np.hypot(*(q - p))
            if L < .02: continue
            n = max(2, int(L / step) + 1); s = np.linspace(0, 1, n)
            nrm = np.array([-(q - p)[1], (q - p)[0]]) / L * .3
            zs = zat(p + (q - p) * s[:, None] + nrm)
            k = rdp1(s * L, zs, tol)
            for j in k[:-1]: V.append(p + (q - p) * s[j]); Z.append(zs[j])
            for u, v in zip(k[:-1], k[1:]):
                walls.append((*(p + (q - p) * s[u]), *(p + (q - p) * s[v]), zs[u], zs[v], s[u] * L, L))
        nn = len(V) - first
        S += [(first + i, first + (i + 1) % nn) for i in range(nn)]
    V = np.array(V); Z = np.array(Z)
    if len(np.unique(lab[m])) > 1 or np.abs(pl[:, :2]).max() > .02:
        t = Delatin(np.ascontiguousarray(zz.astype("f4")), max_error=(.14 if near else G.get("err", .24)) if fine else .5, max_points=1500 if near else 500)
        tv = np.array(t.vertices).reshape(-1, 3)
        # Delatin puts row 0 at y = H-1
        px = b[0] + (tv[:, 0] + .5) * res; py = b[3] - ((H - 1 - tv[:, 1]) + .5) * res
        r = np.round((b[3] - py) / res - .5).astype(int); c = np.round((px - b[0]) / res - .5).astype(int)
        pt = shapely.points(px, py); ok = shapely.contains(poly, pt) & (shapely.distance(poly.boundary, pt) > (.3 if fine else .8))
        V = np.vstack([V, np.column_stack([px, py])[ok]]); Z = np.concatenate([Z, zz[r, c][ok]])
    d = dict(vertices=V, segments=np.array(S))
    if len(rings) > 1:
        d["holes"] = np.array([Polygon(r).representative_point().coords[0] for r in rings[1:]])
    T = triangle.triangulate(d, "p")
    tv = T["vertices"]
    if len(tv) > len(V): Z = np.concatenate([Z, zat(tv[len(V):])])
    return dict(id=oid, tags=tags, poly=poly, zb=zb, zmin=zmin, zt=float(np.percentile(Z, 95)), eave=float(np.median([w[4] for w in walls])),
                v=np.column_stack([tv, Z]).astype("f4"), f=T["triangles"].astype("i4"), walls=np.array(walls, "f4"), fine=fine, src=src,
                planes=len(pl), slope=float(np.median(np.hypot(pl[lab[m], 0], pl[lab[m], 1]) / res)) if m.any() else 0)

def jobs():
    C, M = box(*CORE), box(*MID) if AREA == "bergen" else box(*MID).buffer(-105); deck = spans.clear() if AREA != "bergen" else None
    for e, t, g in osm.areas("bld"):
        if "building" not in t or t["building"] in ("no", "ruins", "construction") or not M.intersects(g): continue
        if t.get("location") == "underground" or t.get("layer", "0").startswith("-"): continue
        if deck is not None and deck.intersects(g): print("left out, under a bridge:", e["id"], t); continue
        for i, p in enumerate(osm.polys(g)):
            yield (f'{e["type"][0]}{e["id"]}' + (f"_{i}" if i else ""), t, p, C.contains(p))

if __name__ == "__main__":
    J = list(jobs()); print(len(J), "footprints", flush=True); t0 = time.time()
    if len(sys.argv) > 1: J = J[::int(sys.argv[1])]
    init()
    with Pool(4 if AREA == "bergen" else 3, init) as p: R = p.map(build, J, chunksize=40)
    err = [r for r in R if r and "err" in r]; R = [r for r in R if r and "err" not in r]
    print(f"{time.time()-t0:.0f}s ok {len(R)} err {len(err)}", err[:3])
    for fine in (True, False):
        q = [r for r in R if r["fine"] == fine]
        if q: print("fine" if fine else "coarse", len(q), "roof tris", sum(len(r["f"]) for r in q), "wall segs", sum(len(r["walls"]) for r in q), "from levels", sum(r["src"] == "levels" for r in q))
    pickle.dump(R, open(WORK / ("buildings.pkl" if len(sys.argv) < 2 else "sample.pkl"), "wb"))
