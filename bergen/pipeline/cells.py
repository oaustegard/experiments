"""The 2 km cells of region.py, from the 1 m survey models and the map. Needs AREA=region, region.py, osm_pbf.py and trim.py first.

  python3 cells.py features         read the map once: work/region/features.pkl
  python3 grade.py                  one smooth height profile for all roads: work/region/grade.pkl
  python3 cells.py build [i,j ...]  geometry of every cell, or of the ones named: work/region/cells/I_J.pkl
  python3 cells.py paint            house colours, decided over the whole region: work/region/paint.pkl
  python3 cells.py pack             data/region/I_J.bin.gz, one file per cell, and data/region/index.json

Neighbouring cells, and a cell and a detailed square, share the vertices along their common border, so that no gap can open between them."""
import json, pickle, sys, time
from multiprocessing import Pool
import cv2, numpy as np, shapely, shapely.affinity
from pydelatin import Delatin
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as ni
from scipy.spatial import Delaunay, cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union
import grid, osm, region
from grade import VERGE, Roads
from common import *
from region import C, HEROES, WIDE

Q = 32              # vertices sit on a grid of 1/32 m
Z0 = 480            # and their heights are counted from here
PAD = 48            # metres read around a window, more than any filter below reaches
CAR = ("motorway", "trunk", "primary", "secondary", "tertiary", "motorway_link", "trunk_link", "primary_link", "secondary_link", "unclassified", "residential", "living_street", "road", "busway", "service")
OBJ = unary_union([HEROES, box(-3760, 16040, -3300, 16500)])     # piers and boats in here belong to the detailed squares
ERR = (2., .8)      # largest height error of the ground in metres: in open country, and by roads and houses
G = {}

# ---- heights ---------------------------------------------------------------------------------------------------------
def raw(n, w):
    """1 m raster `n` over the window w = (x0, y0, x1, y1), whole metres; NaN where there is no cell."""
    x0, y0, x1, y1 = w; a = np.full((y1 - y0, x1 - x0), np.nan, "f4")
    for i in range(x0 // C, (x1 - 1) // C + 1):
        for j in range(y0 // C, (y1 - 1) // C + 1):
            p = RAW / f"{n}_{i}_{j}.npy"
            if not p.exists(): continue
            u0, u1, v0, v1 = max(x0, i * C), min(x1, i * C + C), max(y0, j * C), min(y1, j * C + C)
            a[y1 - v1:y1 - v0, u0 - x0:u1 - x0] = np.load(p, mmap_mode="r")[j * C + C - v1:j * C + C - v0, u0 - i * C:u1 - i * C]
    if n == "dtm":       # roads over underpasses that the terrain model leaves out: low.py patch
        if "patch" not in G: G["patch"] = pickle.load(open(WORK / "patch.pkl", "rb")) if (WORK / "patch.pkl").exists() else []
        for (u0, v0, u1, v1), z in G["patch"]:
            p0, p1, q0, q1 = max(x0, u0), min(x1, u1), max(y0, v0), min(y1, v1)
            if p0 < p1 and q0 < q1: d = a[y1 - q1:y1 - q0, p0 - x0:p1 - x0]; e = z[v1 - q1:v1 - q0, p0 - u0:p1 - u0]; k = np.isfinite(e); d[k] = e[k]
    return a
def burn(gs, w, res=1.):
    gs = [g for g in gs if g is not None and not g.is_empty]; s = (round((w[3] - w[1]) / res), round((w[2] - w[0]) / res))
    return features.rasterize(gs, s, transform=from_origin(w[0], w[3], res, res)).astype(bool) if gs else np.zeros(s, bool)
def hits(k, g):
    """Features of kind k that touch the geometry g."""
    t, v = G[k]; return [v[i] for i in np.sort(t.query(g, predicate="intersects"))]
def fill(a):
    bad = ~np.isfinite(a)
    if bad.all(): return np.zeros_like(a)
    if bad.any(): i = ni.distance_transform_edt(bad, return_distances=False, return_indices=True); a = a[i[0], i[1]]
    return a
def height(w, roads=True):
    """Bare ground over a window: carried level out to the coastline, lakes sunk a little below their surface, roads levelled by grade.py. Also the land mask."""
    p = (w[0] - PAD, w[1] - PAD, w[2] + PAD, w[3] + PAD); b = box(*p); a = fill(raw("dtm", p)); m = burn(hits("land", b), p)
    inner = ni.binary_erosion(m, iterations=2, border_value=1) & (a > .5)
    if inner.any():
        d, i = ni.distance_transform_edt(~inner, return_indices=True); ext = a[i[0], i[1]]
        a = np.where(m & ~inner & (d < 14), np.maximum(a, np.minimum(ext, 6)), a)
    a = np.where(m, np.maximum(a, .7), a)
    for g, z in hits("lake", b):
        k = burn([g], p)
        if k.any(): a = np.where(k, z - np.minimum(cv2.distanceTransform(k.astype("u1"), cv2.DIST_L2, 5) * .4, 1.6), a)
    if roads and (P := G["grade"].pieces(p)):
        r, c = np.nonzero(burn([LineString(q[:, :2]).buffer(q[0, 3] + VERGE) for q in P], p)); z = G["grade"].level(np.column_stack([p[0] + c + .5, p[3] - r - .5])); k = np.isfinite(z); a[r[k], c[k]] = np.maximum(z[k], .7)
    s = np.s_[PAD:-PAD, PAD:-PAD]; return a[s].astype("f4"), m[s]

def rdp(s, z, tol, gap):
    keep = {0, len(s) - 1}; st = [(0, len(s) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = np.abs(z[a + 1:b] - np.interp(s[a + 1:b], [s[a], s[b]], [z[a], z[b]])) / tol[a + 1:b]; i = int(d.argmax())
        if d[i] > 1 or s[b] - s[a] > gap[a:b + 1].min(): i = i + a + 1 if d[i] > 1 else (a + b) // 2; keep.add(i); st += [(a, i), (i, b)]
    return sorted(keep)
def edge(ax, c, o):
    """The shared border x = c (ax 0) or y = c (ax 1) from o to o + 2000: positions along it and heights, the same whichever side asks."""
    w = (c - 3, o - 2, c + 3, o + C + 2) if ax == 0 else (o - 2, c - 3, o + C + 2, c + 3); h, _ = height(w)
    s = np.arange(0, 2 * C + 1) / 2; H = grid.Grid(cv2.GaussianBlur(h, (0, 0), .8), w, 1); z = H.at(np.full(len(s), c), o + s) if ax == 0 else H.at(o + s, np.full(len(s), c))
    # exact and close-set on a road, wider apart the farther from one
    q = np.column_stack([np.full(len(s), c), o + s] if ax == 0 else [o + s, np.full(len(s), c)]); v = G["grade"].level(q); z = np.where(np.isfinite(v), v, z); d = G["grade"].beside(q, reach=60.)
    k = rdp(s, z, np.where(d < VERGE + .2, .05, .3), np.where(np.abs(d - VERGE) < 1.5, .5, np.where(d < 4.5, 2, np.clip(d * 1.4, 6, 80)))); return o + s[k].astype(float), np.maximum(z[k], -5)

# ---- ground mesh -----------------------------------------------------------------------------------------------------
def tin(a, w, err):
    t = Delatin(np.ascontiguousarray(a), max_error=err); v = np.array(t.vertices).reshape(-1, 3)
    return np.column_stack([w[0] + v[:, 0] + .5, w[1] + v[:, 1] + .5, v[:, 2]])      # Delatin's row 0 is the south edge
APART = 6           # metres between the vertices along the edge of a road
def kerbside(w, HG, links=False):
    """Vertices along both edges of every levelled road, and a second row where the verge meets the terrain: x, y and height. The page's triangulation then
    spans the carriageway from edge to edge, because nothing else stands within half the distance between two of them. Without the heights HG: the edges alone.
    With links, also the pairs of vertices that follow each other along an edge."""
    A, B, line, mid = [], [], [], []
    for q in G["grade"].pieces((w[0] - 12, w[1] - 12, w[2] + 12, w[3] + 12)):
        c, z, n = q[:, :2], q[:, 2], len(q); d = c[np.minimum(np.arange(n) + 2, n - 1)] - c[np.maximum(np.arange(n) - 2, 0)]; d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; nx = np.column_stack([-d[:, 1], d[:, 0]]); k = [0]
        # another road right beside this one, often on another level: vertices close enough that the strip between the two stays out of both
        far = np.full(n, APART) if links else np.where(np.minimum(*(G["grade"].beside(c + s * nx * (q[0, 3] + VERGE + 1.5)) for s in (1, -1))) < VERGE + .4, 2, APART)
        while k[-1] < n - 1:
            a = k[-1]; b = min(a + int(far[a:a + APART].min()), n - 1)
            while b > a + 1:
                t = np.arange(1, b - a) / (b - a); e = c[a + 1:b] - (c[a] + (c[b] - c[a]) * t[:, None])
                if np.hypot(*e.T).max() < .12 and np.abs(z[a + 1:b] - (z[a] + (z[b] - z[a]) * t)).max() < .04: break
                b -= 1
            k.append(b)
        mid.append(np.column_stack([c[k], z[k], nx[k] * (q[0, 3] + VERGE)]))
        for s in (1, -1): line.append(np.full(len(k), len(A))); A.append(np.column_stack([c[k] + nx[k] * s * (q[0, 3] + VERGE), z[k]])); B.append(c[k] + nx[k] * s * (q[0, 3] + VERGE + 3.2))
    if not A: return (np.zeros((0, 3)), np.zeros((0, 2), int)) if links else np.zeros((0, 3))
    A, B = np.vstack(A), np.vstack(B); on = G["grade"].beside(A[:, :2]) > VERGE - .25; line = np.concatenate(line)[on]; A = A[on]; B = B[G["grade"].beside(B) > VERGE + 1.6] if HG else B[:0]; V = np.vstack([A, np.column_stack([B, HG.at(*B.T)])]) if len(B) else A
    # where two carriageways run into each other there is no kerb between them: their middles hold the two levels
    M = np.vstack(mid); lost = np.minimum(*(G["grade"].beside(M[:, :2] + s * M[:, 3:]) for s in (1, -1))) <= VERGE - .25; M = M[lost, :3]; V = np.vstack([V, M[np.abs(G["grade"].level(M[:, :2]) - M[:, 2]) < .03]])
    dead = np.zeros(len(V), bool)
    for a, b in sorted(cKDTree(V[:, :2]).query_pairs(1.3)): dead[b] |= not dead[a] and (links or abs(V[a, 2] - V[b, 2]) < .3 or np.hypot(*(V[a, :2] - V[b, :2])) < .5)
    if not links: return V[~dead]
    a = np.nonzero(~dead[:len(A)])[0]; k = (line[a][1:] == line[a][:-1]) & (np.hypot(*(A[a][1:, :2] - A[a][:-1, :2]).T) < APART + 1.5); L = np.column_stack([np.arange(len(a) - 1), np.arange(1, len(a))])[k]
    # from one piece of road to the next, where the edge runs on
    e = np.nonzero(np.bincount(L.ravel(), minlength=len(a)) < 2)[0]; m = cKDTree(A[a[e], :2]).query_pairs(APART + 1.5, output_type="ndarray"); b = G["grade"].beside(np.vstack([A[a[e[m[:, 0]]], :2] * (1 - f) + A[a[e[m[:, 1]]], :2] * f for f in (.25, .5, .75)]) if len(m) else np.zeros((0, 2))).reshape(3, -1)
    return V[~dead], np.vstack([L, e[m[((b > VERGE - .3) & (b < VERGE + .7)).all(0)]]]) if len(m) else L
def carriageway(w, land):
    """Places on every levelled road, a metre apart along it and five across, with its height: where the ground has to be flat."""
    out = []; shapely.prepare(land)
    for q in G["grade"].pieces(w):
        d = np.gradient(q[:, :2], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        for o in (-1, -.5, 0, .5, 1): out.append(np.column_stack([q[:, 0] - d[:, 1] * o * q[:, 3], q[:, 1] + d[:, 0] * o * q[:, 3], q[:, 2]]))
    if not out: return np.zeros((0, 3))
    P = np.vstack(out); P = P[(P[:, 0] > w[0] + .4) & (P[:, 0] < w[2] - .4) & (P[:, 1] > w[1] + .4) & (P[:, 1] < w[3] - .4)]; P = P[shapely.contains_xy(land, *P[:, :2].T)] if len(P) else P
    return P[np.abs(G["grade"].level(P[:, :2]) - P[:, 2]) < .02] if len(P) else P
def flat(u, f, z, q):
    """Height at the places q on the triangles f of the corners u, which are whole numbers."""
    t = u[f].astype(float); lo, hi = t.min(1), t.max(1); i, k = shapely.STRtree(shapely.box(lo[:, 0], lo[:, 1], hi[:, 0], hi[:, 1])).query(shapely.points(q)); a, b, c = t[k, 0], t[k, 1], t[k, 2]; x, y = q[i].T
    d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1]); s = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / d; r = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / d
    ok = np.minimum(np.minimum(s, r), 1 - s - r) > -1e-6; out = np.full(len(q), np.nan); h = z[f[k]]; out[i[ok]] = (s * h[:, 0] + r * h[:, 1] + (1 - s - r) * h[:, 2])[ok]; return out
def lines_of(i, j):
    """Border lines a cell may have vertices on: (axis, value, positions, heights), the detailed squares first."""
    x0, y0 = i * C, j * C; L = [l for l in G["hero"]]
    return L + [(0, x0, *edge(0, x0, y0)), (0, x0 + C, *edge(0, x0 + C, y0)), (1, y0, *edge(1, y0, x0)), (1, y0 + C, *edge(1, y0 + C, x0))]
def mesh(i, j, H, wet, L):
    """Vertices only: the page triangulates them itself (Delaunay), which costs no bytes. That works because the outline is split until each of
    its pieces is an edge of that triangulation. Outline vertices come first, ring by ring, with the land on the left."""
    x0, y0 = i * C, j * C; w = (x0, y0, x0 + C, y0 + C); D = box(*w).difference(HEROES); land = unary_union(hits("land", box(*w))).intersection(D); P = [shapely.geometry.polygon.orient(p) for p in osm.polys(land) if p.area > 25]
    if not P: return None
    HG = grid.Grid(H, w, 1); rings = []
    def border(p):      # the border line a point lies on, and the height there
        for ax, c, s, z in L:
            if abs(p[ax] - c) < .02 and s[0] - .02 <= p[1 - ax] <= s[-1] + .02: return float(np.interp(p[1 - ax], s, z))
    def shared(p, q):
        for l in L:
            ax, c, s, z = l
            if abs(p[ax] - c) < .02 and abs(q[ax] - c) < .02 and s[0] - .02 <= (p[1 - ax] + q[1 - ax]) / 2 <= s[-1] + .02: return l
    qz = lambda p: np.round(np.asarray(p) * Q).astype(int)
    for poly in P:
        for r in [poly.exterior, *poly.interiors]:
            q = np.array(r.coords)[:-1]; R = []
            for a, b in zip(q, np.roll(q, -1, 0)):
                l = shared(a, b); d = b - a
                if l is not None:
                    ax, c, s, z = l; k = (s > min(a[1 - ax], b[1 - ax]) + .06) & (s < max(a[1 - ax], b[1 - ax]) - .06); t, u = s[k], z[k]
                    if d[1 - ax] < 0: t, u = t[::-1], u[::-1]
                    pts = [a, *np.column_stack([np.full(len(t), c), t] if ax == 0 else [t, np.full(len(t), c)])]; zz = [None, *u]
                else: n = max(1, int(np.hypot(*d) / np.clip(1.4 * G["grade"].beside(a + d * np.linspace(0, 1, 9)[:, None], reach=30.).min(), 6, 30))); pts = [a + d * k / n for k in range(n)]; zz = [None] * n
                for p, h in zip(pts, zz):
                    if h is None: h = border(p)
                    p = qz(p); h = max(float(HG.at(*(p / Q))[0]) if h is None else h, .7)
                    if not R or (R[-1][0], R[-1][1]) != tuple(p): R.append((int(p[0]), int(p[1]), h, l is None))
                    else: R[-1] = (*R[-1][:3], l is None)
            while len(R) > 1 and R[0][:2] == R[-1][:2]: R.pop()
            if len(R) > 2: rings.append(R)
    if not rings: return None
    # inside: fine ground by roads and houses, coarser elsewhere
    a = H.copy()
    if wet.any(): f = ni.distance_transform_edt(wet, return_distances=False, return_indices=True); a = a[f[0], f[1]]
    a = cv2.GaussianBlur(a, (0, 0), .8); near = burn([LineString(c).buffer(16) for _, c in hits("road", box(*w))] + [g.buffer(14) for _, _, g in hits("bld", box(*w))], w)
    A, B = tin(a, w, ERR[0]), tin(a, w, ERR[1]); at = lambda v: near[np.clip((w[3] - v[:, 1]).astype(int), 0, C - 1), np.clip((v[:, 0] - w[0]).astype(int), 0, C - 1)]
    I = np.vstack([A[~at(A)], B[at(B)]])[:, :2]; I = I[G["grade"].beside(I) > VERGE + 2.4]; K = kerbside(w, HG); I, ZI = np.vstack([K[:, :2], I]), np.r_[K[:, 2], np.full(len(I), np.nan)]; slots = G.get("low", {}).get(f"{i}_{j}", []); shut = unary_union([q["clear"] for q in slots]) if slots else Polygon(); shapely.prepare(shut)
    if slots: F = np.vstack([q["F"] for q in slots]); k = ~shapely.contains_xy(shut, *I.T); I, ZI = np.vstack([F[:, :2], I[k]]), np.r_[F[:, 2], ZI[k]]     # the mouths of underpasses bring vertices of their own
    I, k = np.unique(np.round(I * 4).astype(int) * (Q // 4), axis=0, return_index=True); ZI = ZI[k]; shapely.prepare(land)
    def segments(): return np.array([(*R[k][:2], *R[(k + 1) % len(R)][:2]) for R in rings for k in range(len(R))], float)
    s = segments(); ln = shapely.multilinestrings([shapely.linestrings(s.reshape(-1, 2, 2))])[0]; pt = shapely.points(I / Q); k = shapely.contains(land, pt) & (shapely.distance(shapely.affinity.scale(ln, 1 / Q, 1 / Q, origin=(0, 0)), pt) > np.where(np.isfinite(ZI), .3, 1.2)); I, ZI = I[k], ZI[k]
    # nothing may stand inside the circle on an outline piece
    T = cKDTree(I); m, r = (s[:, :2] + s[:, 2:]) / 2, np.hypot(*(s[:, 2:] - s[:, :2]).T) / 2; dead = np.unique(np.concatenate([np.array(v, int) for v in T.query_ball_point(m, r + 8)])) if len(I) else np.zeros(0, int); I, ZI = np.delete(I, dead, 0), np.delete(ZI, dead)
    road, more = None, 0
    for turn in range(40):
        V = np.array([p[:2] for R in rings for p in R] + I.tolist()); u, inv = np.unique(V, axis=0, return_inverse=True); inv = inv.ravel(); f = Delaunay(u - u[0]).simplices; E = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); E = np.unique(E[:, 0].astype("i8") * len(u) + E[:, 1]); k = 0; miss = 0; out = []
        for R in rings:
            S = []; ia = inv[k:k + len(R)].astype("i8"); ib = np.roll(ia, -1); there = np.isin(np.minimum(ia, ib) * len(u) + np.maximum(ia, ib), E) | (ia == ib)
            for q in range(len(R)):
                p, n = R[q], R[(q + 1) % len(R)]; S.append(p)
                if there[q]: continue
                c = ((p[0] + n[0]) // 2, (p[1] + n[1]) // 2); miss += 1
                if c not in (p[:2], n[:2]): S.append((*c, float(HG.at(c[0] / Q, c[1] / Q)[0]) if p[3] else (p[2] + n[2]) / 2, p[3]))
            k += len(R); out.append(S)
        rings = out
        if miss: continue
        # the outline holds; now look along every road, and put a vertex wherever the ground between the kerbs is not at the level of the road
        if road is None: road = carriageway(w, land); road = road[~shapely.contains_xy(shut, *road[:, :2].T)] if len(road) else road
        if not len(road) or more >= 16: break
        look = np.arange(len(road)) if not more else np.nonzero(cKDTree(I[-last:] / Q).query(road[:, :2], distance_upper_bound=14.)[0] < 14)[0]       # after the first round, only near the new vertices
        A = np.array([p[2] for R in rings for p in R]); Z = np.concatenate([A, np.where(np.isfinite(ZI), ZI, HG.at(I[:, 0] / Q, I[:, 1] / Q))]); zu = np.zeros(len(u)); zu[inv] = Z; off = np.zeros(len(road)); off[look] = np.abs(flat(u, f, zu, road[look, :2] * Q) - road[look, 2]); bad = np.nonzero(off > .06)[0]; more += 1
        if not len(bad): break
        bad = bad[np.argsort(-off[bad])]; q = np.round(road[bad, :2] * 4).astype(int) * (Q // 4); _, k = np.unique(q, axis=0, return_index=True); k = np.sort(k); q, zq = q[k], road[bad[k], 2]
        d0 = cKDTree(u).query(q)[0]; ok = (d0 > 7) & ~np.isin(np.arange(len(q)), sorted({b for a, b in cKDTree(q).query_pairs(1.2 * Q)})); q, zq = q[ok], zq[ok]
        if not len(q): break
        I, ZI, last = np.vstack([I, q]), np.r_[ZI, zq], len(q)
    z = np.where(np.isfinite(ZI), ZI, HG.at(I[:, 0] / Q, I[:, 1] / Q)); o = np.array([x0 + C // 2, y0 + C // 2])
    m = lambda x, y: sum(((x >> b & 1) << 2 * b | (y >> b & 1) << 2 * b + 1) for b in range(12)); g = np.argsort(m((I[:, 0] // Q - x0) // 12, (I[:, 1] // Q - y0) // 12), kind="stable"); I, z = I[g], z[g]
    return dict(rings=[np.array([(p[0] - o[0] * Q, p[1] - o[1] * Q, round((max(p[2], .7) - Z0) * Q), p[3]) for p in R]) for R in rings], inner=np.column_stack([(I - o * Q) // (Q // 4), np.round((z - Z0) * 16)]).astype(int), missed=miss, area=float(sum(p.area for p in P)), slots=[dict(q=np.round(np.array(q["quad"].exterior.coords)[:4] - o, 2).ravel().tolist(), z=round(q["cap"], 2)) for q in slots])

# ---- what lies on the ground -------------------------------------------------------------------------------------------
GREEN = dict(leisure=("park", "garden", "pitch", "playground", "golf_course"), landuse=("grass", "cemetery", "village_green", "recreation_ground", "allotments", "meadow", "farmland", "orchard", "farmyard"), natural=("grassland",))
YARD = ("industrial", "commercial", "retail", "harbour", "port", "railway", "garages", "quarry")
SD = 24.
def width(t):
    from ground import WID, FOOT
    h = t.get("highway")
    if h in WID:
        try: n = float(t.get("lanes", 0))
        except ValueError: n = 0
        return max(3.2 if h == "service" else WID[h], n * 3.3)
    return FOOT.get(h, 0)
def sample(a, b, w, n):
    """Satellite band `a`, which covers the box b at 10 m, over the window w as n x n pixels."""
    k = 3; c0, r0 = (w[0] - b[0]) / 10 - k, (b[3] - w[3]) / 10 - k; m = round((w[2] - w[0]) / 10) + 2 * k; r0, c0 = int(r0), int(c0)
    q = a[max(r0, 0):r0 + m, max(c0, 0):c0 + m].astype("f4")
    if q.shape[:2] != (m, m): q = np.pad(q, [(max(-r0, 0), 0), (max(-c0, 0), 0)] + [(0, 0)] * (q.ndim - 2), mode="edge"); q = np.pad(q, [(0, m - q.shape[0]), (0, m - q.shape[1])] + [(0, 0)] * (q.ndim - 2), mode="edge")
    s = n / (m - 2 * k); M = np.float32([[1 / s, 0, k - .5 + .5 / s], [0, 1 / s, k - .5 + .5 / s]]); return cv2.warpAffine(q, M, (n, n), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
def ndvi(a): return (a[..., 3] - a[..., 0]) / (a[..., 3] + a[..., 0] + 1)
def cover(w, sat):
    """Signed distances to the edges of carriageways, paving and grass as one 1024 px picture."""
    from ground import WID
    b = box(*w).buffer(10); n = 4096; res = (w[2] - w[0]) / n; car, paved, green, gravel = [], [], [], []
    for t, c in hits("road", b):
        g = LineString(c); h = t["highway"]; k = width(t)
        if t.get("bridge") in ("yes", "viaduct") or not k: continue
        if h in WID:
            if t.get("area") == "yes": continue
            car.append(g.buffer(k / 2))
            if t.get("sidewalk") in ("both", "left", "right", "yes"): paved.append(g.buffer(k / 2 + 1.9))
        else: (gravel if t.get("surface") in ("ground", "fine_gravel", "gravel", "dirt", "compacted", "earth", "rock", "wood", "grass", "unpaved") or h in ("path", "track") else paved).append(g.buffer(k / 2))
    yard = []
    for t, g in hits("area", b):
        if t.get("highway") in ("pedestrian", "footway", "platform") or t.get("place") == "square" or t.get("area:highway") or t.get("man_made") == "quay": paved.append(g)
        elif t.get("amenity") == "parking" and t.get("parking") in (None, "surface", "street_side"): car.append(g)
        elif any(t.get(k) in v for k, v in GREEN.items()) and t.get("surface") not in ("asphalt", "paving_stones", "sett", "gravel", "fine_gravel"): green.append(g)
        elif t.get("landuse") in YARD: yard.append(g)
    R = lambda gs: burn(gs, w, res); car, paved, green, gravel, yard = map(R, (car, paved, green, gravel, yard)); nd = cv2.resize(sat, (n, n), interpolation=cv2.INTER_LINEAR)
    grass = (green | (nd > .5)) & ~car & ~paved & ~gravel; car |= yard & (nd < .33) & ~grass & ~paved; paved &= ~car
    def sdf(m):
        m = m.astype("u1"); d = np.minimum(cv2.distanceTransform(m, cv2.DIST_L2, 5), 5.3 / res) - np.minimum(cv2.distanceTransform(1 - m, cv2.DIST_L2, 5), 5.3 / res)
        return np.clip(128 + cv2.resize(d * res, (n // 4, n // 4), interpolation=cv2.INTER_AREA) * SD, 0, 255).astype("u1")
    return np.dstack([sdf(grass), sdf(paved), sdf(car)]), car      # blue, green, red: OpenCV's order

TREE = 6.25         # metres: one tree at most in each square of this size
def woods(w, can, bare):
    """For each square: height of its tallest treetop in metres (0: none) and kind (0 leafy, 1 spruce, 2 pine); and where in the square it stands, for trees at the edge of a wood or alone."""
    n = round(C / TREE); sm = cv2.GaussianBlur(can, (0, 0), 1.); pk = (sm == cv2.dilate(sm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))) & (sm > 1.8) & (can > 2)
    r, c = np.nonzero(pk); h = np.minimum(cv2.dilate(can, np.ones((3, 3)))[r, c], 40); o = np.argsort(h); r, c, h = r[o], c[o], h[o]; R, K = ((r + .5) / TREE).astype(int), ((c + .5) / TREE).astype(int)
    H = np.zeros((n, n), "f4"); P = np.zeros((n, n), int); H[R, K] = h; P[R, K] = ((r + .5) / TREE % 1 * 8).astype(int) * 8 + ((c + .5) / TREE % 1 * 8).astype(int)     # the tallest is written last
    ever, spring = bare; rng = np.random.default_rng(5); e = ever + rng.normal(0, .02, (n, n)) > 0; kind = np.where(e, np.where((spring + rng.normal(0, .015, (n, n)) > .785) & (H > 8), 1, 2), 0)
    t = H > 0; H = np.where(t & (spring < .3) & (H < 5), 0, H); t = H > 0      # low things on bare ground are not trees
    dense = ni.uniform_filter(t.astype("f4"), 3) > .5; code = np.where(t, np.clip(np.round(H), 2, 63).astype(int) | kind << 6, 0).astype("u1"); return code, P

def jhash(a, b):
    """The page's hash(a, b), which places the trees of a dense wood."""
    m = 0xffffffff; h = (np.asarray(a, "i8") * 374761393 + np.asarray(b, "i8") * 668265263) & m; h = ((h ^ h >> 13) * 1274126177) & m; return (h ^ h >> 16) / 4294967296
def clearing(ij, w, code, spot):
    """Keep trunks and crowns off the roads, and trunks off the footpaths: a tree on its own moves within its square if that is enough, any other is left out."""
    n = code.shape[0]; r, c = np.mgrid[0:n, 0:n]; a, b = jhash(ij[0] * 8191 + c, ij[1] * 131071 + r), jhash(r + 77, c + ij[0]); kind, h = code >> 6, code & 63; room = .8 + .6 * np.where(kind == 1, 1.1 + h * .15, 1.3 + h * .19)
    walk = [LineString(q).buffer(width(t) / 2 + .4) for t, q in hits("road", box(*w)) if 0 < width(t) < 5 and t["highway"] not in CAR]; foot = shapely.STRtree(walk)
    def bad(x, y, m): q = np.column_stack([x, y]); v = (G["grade"].beside(q, True) < m) | (G["lane"].beside(q) < np.minimum(m, 1.2)); v[foot.query(shapely.points(q), predicate="within")[0]] = True; return v
    place = lambda fx, fy, k: (w[0] + (c[k] + fx) * TREE, w[3] - (r[k] + fy) * TREE); opts = [(((q & 7) + .5) / 8, ((q >> 3) + .5) / 8) for q in range(64)]; moved = lost = 0
    for turn in range(12):
        t = code > 0; dense = ni.uniform_filter(t.astype("f4"), 3) > .5; k = np.nonzero(t); fx = np.where(dense[k], a[k], ((spot[k] & 7) + .5) / 8); fy = np.where(dense[k], b[k], ((spot[k] >> 3) + .5) / 8); v = bad(*place(fx, fy, k), room[k])
        if not v.any(): break
        k = (k[0][v], k[1][v]); fx, fy = fx[v], fy[v]; best = np.full(len(fx), 99.); to = np.zeros(len(fx), int)
        for q, (u, s) in enumerate(opts):
            d = np.hypot(u - fx, s - fy); m = np.nonzero(~dense[k] & (d < best) & (d < .6))[0]
            if len(m): m = m[~bad(*place(u, s, (k[0][m], k[1][m])), room[k][m])]; best[m] = d[m]; to[m] = q
        go = best < 9; spot[k[0][go], k[1][go]] = to[go]; code[k[0][~go], k[1][~go]] = 0; moved += int(go.sum()); lost += int((~go).sum())
    t = code > 0; dense = ni.uniform_filter(t.astype("f4"), 3) > .5; return code, spot[t & ~dense].astype("u1"), moved, lost
def boats(w, H, wet):
    """Moored boats: small things that stand up from the water within 26 m of a pier. The 1 m model is enlarged four times first."""
    from objects import comps
    b = box(*w); near = [g for g in hits("pier", b)]
    if not near: return []
    out = []; house = [g.buffer(1) for _, _, g in hits("bld", b.buffer(60))]; deck = [LineString(c).buffer(width(t) / 2 + 4) for t, c in hits("road", b.buffer(60)) if t.get("bridge")]
    for q in osm.polys(unary_union([g.buffer(27) for g in near])):
        x0, y0, x1, y1 = [int(v) for v in q.bounds]; W = (x0 - 12, y0 - 12, x1 + 13, y1 + 13)
        if (W[2] - W[0]) * (W[3] - W[1]) > 1.2e6: continue
        a = np.nan_to_num(raw("dom", W), nan=-1); a = cv2.resize(a, (a.shape[1] * 4, a.shape[0] * 4), interpolation=cv2.INTER_CUBIC); B = lambda gs: burn(gs, W, .25)
        land = B(hits("land", box(*W))); off = B([g.buffer(.7) for g in hits("pier", box(*W))] + house + deck); top = a - cv2.morphologyEx(a, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (29, 29)))
        d = cv2.distanceTransform((~land).astype("u1"), cv2.DIST_L2, 5) * .25; m = (top > .4) & ~land & ~off & (d > 1.2) & B([q]); m = cv2.morphologyEx(m.astype("u1"), cv2.MORPH_OPEN, np.ones((4, 4), "u1")).astype(bool)
        for c in comps(m, a, 60, W):
            if 4 < c[2] < 26 and 1.4 < c[3] < 7 and 1.6 < c[2] / c[3] < 5.5 and c[6] > .55 and c[5] + .9 < .7 * c[2] and b.contains(Point(c[0], c[1])) and not OBJ.contains(Point(c[0], c[1])): out.append([*c[:5], max(c[5] + .9, 1.4)])
    return out
def piers(w):
    b = box(*w); out = []
    for g in hits("pier", b):
        for p in osm.polys(g.difference(unary_union(hits("land", g)).buffer(-.5))):
            p = p.simplify(.2); c = p.representative_point()
            if p.area < 5 or not b.contains(c) or OBJ.contains(c): continue
            q = np.array([c.coords[0]] + [p.exterior.interpolate(s, normalized=True).coords[0] for s in np.linspace(0, 1, 12)]); W = (int(q[:, 0].min()) - 2, int(q[:, 1].min()) - 2, int(q[:, 0].max()) + 3, int(q[:, 1].max()) + 3)
            z = grid.Grid(np.nan_to_num(raw("dom", W)), W, 1).at(q[:, 0], q[:, 1]); out.append(dict(z=round(float(np.clip(np.median(z), .5, 3.2)), 2), r=np.round(np.array(p.exterior.coords)[:-1], 2).tolist(), h=[np.round(np.array(i.coords)[:-1], 2).tolist() for i in p.interiors]))
    return out
def smooth(a, k):
    for _ in range(k): a[1:-1] = (a[:-2] + 2 * a[1:-1] + a[2:]) / 4
    return a
def resample(c, step):
    l = LineString(c); n = max(2, int(l.length / step) + 1); return np.array([l.interpolate(s, normalized=True).coords[0] for s in np.linspace(0, 1, n)])
def deck(z, step):
    """A deck is stiff: the smooth line closest to most of the survey, so that a gap in it (water below) or a lorry on it leaves no mark."""
    n = len(z)
    if n < 4: return np.linspace(z[0], z[-1], n)
    D = np.diff(np.eye(n), 2, axis=0); D = D.T @ D * (45 / step) ** 4 * .02; q = np.linspace(np.median(z[:3]), np.median(z[-3:]), n) if n < 8 else ni.median_filter(z, 7, mode="nearest")
    for _ in range(40): r = z - q; q = np.linalg.solve(np.diag(1 / np.maximum(np.abs(r), .05) ** 1.4 * .05 ** .4 + 1e-6) + D * .05, z / np.maximum(np.abs(r), .05) ** 1.4 * .05 ** .4 + 1e-6 * z)
    return q
def span(c, k):
    """A bridge deck of width k along the line c at the height of the surface model: points every 4 m, and the ground below them."""
    p = resample(c, 4); d = np.gradient(p, axis=0); n = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.linalg.norm(d, axis=1), 1e-6)[:, None]; W = (int(p[:, 0].min()) - 12, int(p[:, 1].min()) - 12, int(p[:, 0].max()) + 13, int(p[:, 1].max()) + 13)
    D = grid.Grid(np.nan_to_num(raw("dom", W)), W, 1); z = deck(np.percentile(np.stack([D.at(*(p + n * o).T) for o in np.linspace(-k * .3, k * .3, 5)]), 25, axis=0), 4)
    h, m = height(W, False); g = np.where(grid.Grid(m.astype("f4"), W, 1).at(*p.T) > .5, grid.Grid(h, W, 1).at(*p.T), 0); return np.column_stack([p, np.maximum(z, g + .02), g])
def bridges(w):
    """Bridge decks at the height of the surface model. A bridge belongs to the cell its middle is in."""
    out = []; b = box(*w)
    for t, c in hits("bridge", b):
        g = LineString(c)
        if not b.contains(g.interpolate(.5, normalized=True)) or HEROES.contains(g) or g.length < 6: continue
        k = width(t) or 3.5; q = span(c, k); out.append(dict(w=round(float(k), 1), k=t.get("highway", "rail"), p=np.round(q[:, :3], 2).tolist(), g=np.round(q[:, 3], 1).tolist()))
    return out
def lamps(w, car):
    """Street lamps every 38 m along roads mapped as lit, or that run between houses."""
    from ground import WID
    b = box(*w); T = G["bld"][0]; out = []; n = car.shape[0]; res = C / n
    for t, c in hits("road", b):
        h = t["highway"]
        if h not in WID or t.get("lit") == "no" or t.get("tunnel") or t.get("bridge") or h in ("service", "motorway_link"): continue
        g = LineString(c)
        if g.length < 25: continue
        s = np.arange(12, g.length, 38.); p = shapely.get_coordinates(shapely.line_interpolate_point(g, s)); q = shapely.get_coordinates(shapely.line_interpolate_point(g, s + 1)); d = q - p; l = np.hypot(*d.T); k = l > .1; p, d, l = p[k], d[k], l[k]
        if t.get("lit") != "yes" and len(p):
            m = np.bincount(T.query(shapely.points(p), predicate="dwithin", distance=70)[0], minlength=len(p)); p, d, l = p[m > 4], d[m > 4], l[m > 4]
        for i, (a, e, r) in enumerate(zip(p, d, l)):
            o = (width(t) / 2 + 1.3) * (1 if h not in ("motorway", "trunk") or i % 2 else -1); x, y = a[0] - e[1] / r * o, a[1] + e[0] / r * o
            if not (w[0] < x < w[2] and w[1] < y < w[3]) or HEROES.contains(Point(x, y)) or G["grade"].beside(np.array([[x, y]]), True)[0] < .7 or G["lane"].beside(np.array([[x, y]]))[0] < .9 or car[int((w[3] - y) / res), int((x - w[0]) / res)] or len(T.query(Point(x, y), predicate="intersects")): continue
            out.append((x, y, np.arctan2(-(x - a[0]), (y - a[1])) + np.pi / 2))
    out = np.array(out).reshape(-1, 3)
    if len(out) < 2: return out
    dead = set(); [dead.add(max(q)) for q in cKDTree(out[:, :2]).query_pairs(14)]; return np.delete(out, list(dead), 0)

# ---- one cell ----------------------------------------------------------------------------------------------------------
def spring(w, n):
    """How evergreen the ground cover is (above 0: evergreen) and its vegetation index in early spring, over w as n x n pixels."""
    b = region.BOX; r0, c0 = (b[3] - w[3]) // 10, (w[0] - b[0]) // 10; m = (w[2] - w[0]) // 10; a = np.array(G["bare"][:, :, r0:r0 + m, c0:c0 + m]).astype("f4"); ok = ~np.isin(a[:, 2], (0, 1, 3, 8, 9, 10))
    with np.errstate(all="ignore"):
        import warnings; warnings.simplefilter("ignore"); med = lambda v: np.nan_to_num(np.nanmedian(np.where(ok, v, np.nan), 0)); nd = med((a[:, 1] - a[:, 0]) / (a[:, 1] + a[:, 0] + 1)); e = nd - med(a[:, 1]) / 8700 - .417
    return [cv2.resize(v, (n, n), interpolation=cv2.INTER_LINEAR) for v in (e, nd)]
def sacred(t): return t.get("building") in ("church", "chapel") or t.get("amenity") == "place_of_worship"
def church(oid, t, g, dtm):
    """Churches are the buildings people look for, and a 1 m survey loses their towers: these few get the 25 cm one, like the town centre."""
    import roofs, fetch
    p = RAW / "church" / f"{oid}.npz"; p.parent.mkdir(exist_ok=True); x0, y0, x1, y1 = g.bounds; w = (int(x0) - 4, int(y0) - 4, int(x1) + 5, int(y1) + 5)
    if not p.exists(): np.savez_compressed(p, w=w, z=fetch.tile("NHM_DOM_25832", w[0], w[1], w[2] - w[0], w[3] - w[1], .25))
    q = np.load(p); roofs.G.update(dom=grid.Grid(q["z"], tuple(int(v) for v in q["w"]), .25), dtm=dtm); roofs.G.setdefault("dom1", None) 
    best = None, 1e9
    for e in (.24, .4, .6, .9, 0):        # a cell's format has room for 255 corners; the 1 m survey is a candidate too, and the closest roof wins
        roofs.G["err"] = e; r = roofs.build((oid, t, g, e > 0))
        if not r or "err" in r or len(r["v"]) > 255: continue
        k = r["v"][r["f"]].astype("f8"); s = np.random.default_rng(1).dirichlet([1, 1, 1], 24); m = np.einsum("sk,fkd->fsd", s, k); u, v = k[:, 1, :2] - k[:, 0, :2], k[:, 2, :2] - k[:, 0, :2]; area = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]); d = np.abs(roofs.G["dom"].at(m[..., 0].ravel(), m[..., 1].ravel()).reshape(m.shape[:2]) - m[..., 2]); off = float((np.nanmean(d, 1) * area).sum() / area.sum())
        if off < best[1] - .05: best = r, off
    return best[0]
def cell(ij):
    t0 = time.time(); i, j = ij; w = (i * C, j * C, i * C + C, j * C + C); b = box(*w); H, land = height(w)
    if land.sum() < 40: return None
    import roofs
    R = dict(cell=[i, j]); M = mesh(i, j, H, ~land, lines_of(i, j))
    if M is None: return None
    R["mesh"] = M; D = b.difference(HEROES); dom = raw("dom", (w[0] - 20, w[1] - 20, w[2] + 20, w[3] + 20)); W = (w[0] - 20, w[1] - 20, w[2] + 20, w[3] + 20); H2, _ = height(W)
    roofs.G.update(dom1=grid.Grid(dom, W, 1), dtm=grid.Grid(H2, W, 1)); B = []
    for oid, t, g in hits("bld", b):
        c = g.centroid
        if not (w[0] <= c.x < w[2] and w[1] <= c.y < w[3]) or G["inhero"](g): continue
        q = sacred(t) and church(oid, t, g, roofs.G["dtm"]) or roofs.build((oid, t, g, False))
        if q and "err" not in q: B.append(q)
        elif q: print("roof", oid, q["err"])
    R["bld"] = B
    s2 = sample(G["s2"], WIDE, w, 200); nd = ndvi(sample(G["s2"], WIDE, w, 1000)); R["ground"], car = cover(w, nd); R["colour"] = s2[..., :3]
    can = np.nan_to_num(dom)[20:-20, 20:-20] - H; off = burn([g.buffer(1) for _, _, g in hits("bld", b.buffer(5))] + [LineString(c).buffer(width(t) / 2 + 1) for t, c in hits("road", b) if t.get("bridge")] + [g for g, _ in hits("lake", b)] + [g for g in hits("pier", b)], w) | ~land
    wire = burn([LineString(c).buffer(14 if t["power"] == "line" else 5) for t, c in hits("wire", b)], w); can = np.where(wire, cv2.morphologyEx(np.clip(can, -1, 60).astype("f4"), cv2.MORPH_OPEN, np.ones((3, 3), "u1")), can)
    can = np.where(off | burn([HEROES], w), 0, np.clip(can, 0, 40)).astype("f4"); n = round(C / TREE); R["trees"], R["spot"], *R["cleared"] = clearing(ij, w, *woods(w, can, spring(w, n)))
    R["top"] = cv2.resize(np.where(land, H, -4).astype("f4"), (200, 200), interpolation=cv2.INTER_AREA), cv2.resize(can * (ni.uniform_filter((can > 2).astype("f4"), 9) > .45), (200, 200), interpolation=cv2.INTER_AREA)      # for wide.py
    R["lakes"] = [(p.simplify(.5), z) for g, z in hits("lake", b) for p in osm.polys(g.intersection(D)) if p.area > 60]; R["piers"] = piers(w); R["boats"] = boats(w, H, ~land); R["bridges"] = bridges(w); R["lamps"] = lamps(w, car); R["secs"] = time.time() - t0
    return R
def anew(ij):
    """Mesh the ground of a published cell again, and leave everything else in its file as it is."""
    import gzip
    from export import split
    from trim import unpack
    i, j = ij; f = OUT / f"{i}_{j}.bin.gz"; A, meta = unpack(f); A = dict(A); H, land = height((i * C, j * C, i * C + C, j * C + C)); M = mesh(i, j, H, ~land, lines_of(i, j)); was = len(f.read_bytes())
    ring = np.vstack(M["rings"]); A["o"] = split(np.vstack([np.diff(r[:, :3], axis=0, prepend=[[0, 0, 0]]) for r in M["rings"]]).astype("<i4").T.copy()); A["on"] = np.array([len(r) for r in M["rings"]]).astype("<u2"); A["ok"] = np.packbits(ring[:, 3].astype(bool)); A["v"] = split(np.diff(M["inner"], axis=0, prepend=[[0, 0, 0]]).astype("i2").T.copy()) if len(M["inner"]) else np.zeros((2, 0), "u1")
    meta.pop("slots", 0); meta |= dict(slots=M["slots"]) if M["slots"] else {}; save(f, A, meta); return ij, M["missed"], len(M["inner"]), len(f.read_bytes()) - was
def save(f, A, meta):
    import gzip
    h, blob = {}, b""
    for k, a in A.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    q = json.dumps(dict(arrays=h, meta=meta), separators=(",", ":")).encode(); q += b" " * (-(len(q) + 4) % 8); f.write_bytes(gzip.compress(np.uint32(len(q)).tobytes() + q + blob, 9))
def tried(ij):
    t = time.time()
    try: return *anew(ij), round(time.time() - t, 1)
    except Exception: import traceback; return ij, traceback.format_exc()[-700:], 0, 0, 0
def ground(ij):
    i, j = ij; p = WORK / "cells" / f"{i}_{j}.pkl"; R = pickle.load(open(p, "rb")); H, land = height((i * C, j * C, i * C + C, j * C + C)); n = len(R["mesh"]["inner"]); M = mesh(i, j, H, ~land, lines_of(i, j)); R["mesh"] = M; pickle.dump(R, open(p, "wb")); return ij, len(M["inner"]) - n, M["missed"]
def run(ij):
    try: R = cell(ij)
    except Exception as e:
        import traceback; return ij, traceback.format_exc()[-900:]
    p = WORK / "cells" / f"{ij[0]}_{ij[1]}.pkl"
    if R is None: p.unlink(missing_ok=True); return ij, None
    pickle.dump(R, open(p, "wb")); return ij, dict(outline=sum(map(len, R["mesh"]["rings"])), verts=len(R["mesh"]["inner"]), missed=R["mesh"]["missed"], bld=len(R["bld"]), trees=int((R["trees"] > 0).sum()), moved=R["cleared"][0], lost=R["cleared"][1], spots=len(R["spot"]), piers=len(R["piers"]), boats=len(R["boats"]), bridges=len(R["bridges"]), lamps=len(R["lamps"]), secs=round(R["secs"], 1))

# ---- the map, read once ------------------------------------------------------------------------------------------------
def read():
    t0 = time.time(); F = {}; B = box(*region.BOX); cells = unary_union([box(i * C, j * C, i * C + C, j * C + C) for i, j in region.candidates()]).buffer(120); shapely.prepare(cells); from ground import is_lowered
    F["bld"] = [(f'{e["type"][0]}{e["id"]}' + (f"_{k}" if k else ""), t, p) for e, t, g in osm.areas("bld") if "building" in t and t["building"] not in ("no", "ruins", "construction") and t.get("location") != "underground" and not t.get("layer", "0").startswith("-") and cells.intersects(g) for k, p in enumerate(osm.polys(g))]; print("buildings", len(F["bld"]), f"{time.time() - t0:.0f}s", flush=True)
    F["road"], F["bridge"], F["wire"], F["pier"] = [], [], [], []
    for e, t, c in osm.lines("way"):
        if not cells.intersects(LineString(c)): continue
        h = t.get("highway")
        if h and not is_lowered(t) and h not in ("proposed", "construction", "razed"): F["road"].append((t, c))
        if t.get("bridge") in ("yes", "viaduct", "cantilever") and (h and h != "proposed" or t.get("railway") in ("rail", "light_rail", "tram")): F["bridge"].append((t, c, e["id"]))
        if t.get("power") in ("line", "minor_line"): F["wire"].append((t, c))
        if t.get("man_made") == "pier" and not (len(c) > 3 and np.allclose(c[0], c[-1])): F["pier"].append(LineString(c).buffer(1.3, cap_style="flat"))
    F["area"], F["lake"] = [], []
    for e, t, g in osm.areas("area"):
        if not cells.intersects(g): continue
        if t.get("natural") == "water" and t.get("water") not in ("drain", "stream", "river") and g.area > 400: F["lake"].append(g)
        elif t.get("man_made") == "pier": F["pier"].append(g)
        elif any(k in t for k in ("landuse", "leisure", "highway", "place", "area:highway", "amenity", "man_made")) or t.get("natural") == "grassland": F["area"].append((t, g))
    print({k: len(v) for k, v in F.items()}, f"{time.time() - t0:.0f}s", flush=True)
    # land: faces of the coastline network whose ground stands above the sea. A coastline in OpenStreetMap has land on its left.
    ls = [LineString(c) for _, _, c in osm.lines("coast")]; net = unary_union([l.intersection(B) for l in ls if l.intersects(B)] + [B.exterior]); faces = list(polygonize(net)); T = shapely.STRtree(faces); left, right = np.zeros(len(faces)), np.zeros(len(faces))
    for l in ls:
        c = np.array(l.coords); d = np.diff(c, axis=0); L = np.hypot(*d.T); k = L > .5; m = (c[:-1] + c[1:])[k] / 2; n = np.column_stack([-d[:, 1], d[:, 0]])[k] / L[k, None] * .15
        for v, s in ((left, 1), (right, -1)):
            a, f = T.query(shapely.points(m + n * s), predicate="within"); np.add.at(v, f, L[k][a])
    land = unary_union([f for f, a, b in zip(faces, left, right) if a > b]); land = shapely.make_valid(land.simplify(.8)); F["land"] = [p for p in osm.polys(land) if p.area > 25]; print("faces", len(faces), "land parts", len(F["land"]), "km2 %.0f" % (sum(p.area for p in F["land"]) / 1e6), f"{time.time() - t0:.0f}s", flush=True)
    # big land polygons are cut into the cells' squares, so that a lookup does not drag a whole island along
    cut = []
    for p in F["land"]:
        x0, y0, x1, y1 = [int(v // C) for v in p.bounds]
        if (x1 - x0) * (y1 - y0) < 2: cut.append(p); continue
        shapely.prepare(p)
        for i in range(x0, x1 + 1):
            for j in range(y0, y1 + 1):
                s = box(i * C, j * C, i * C + C, j * C + C)
                if p.intersects(s): cut += osm.polys(p.intersection(s))
    F["land"] = cut
    # a lake's surface is the median survey height well inside it
    out = []
    for g in F["lake"]:
        w = [int(v) for v in g.bounds]; W = (w[0] - 1, w[1] - 1, w[2] + 2, w[3] + 2)
        if (W[2] - W[0]) * (W[3] - W[1]) > 6e7: continue
        a = raw("dtm", W); m = burn([g.buffer(-4)], W); m = m if m.sum() > 9 else burn([g], W); v = a[m & np.isfinite(a)]
        if len(v) > 9 and np.median(v) > .8: out.append((g, float(np.median(v))))
    F["lake"] = out; pickle.dump(F, open(WORK / "features.pkl", "wb")); print("lakes", len(out), f"{time.time() - t0:.0f}s")
def ready(level=True):
    import spans
    F = pickle.load(open(WORK / "features.pkl", "rb")); geo = dict(bld=lambda v: v[2], road=lambda v: LineString(v[1]), bridge=lambda v: LineString(v[1]), wire=lambda v: LineString(v[1]), area=lambda v: v[1], lake=lambda v: v[0], pier=lambda v: v, land=lambda v: v)
    F["bridge"] = [v[:2] for v in F["bridge"] if v[2] not in spans.DRAWN]
    for k, f in geo.items(): G[k] = (shapely.STRtree([f(v) for v in F[k]]), F[k])
    if level: G["grade"] = Roads(); G["lane"] = Roads("lanes.pkl")
    for k, n in (("s2", "s2.npy"), ("bare", "s2_bare.npy")):        # the ground alone can be built without the satellite pictures
        if (RAW / n).exists(): G[k] = np.load(RAW / n, mmap_mode="r")
    G["hero"] = pickle.load(open(WORK / "hero_lines.pkl", "rb")); G["low"] = {}
    if (WORK / "low.pkl").exists():
        for q in pickle.load(open(WORK / "low.pkl", "rb")): G["low"].setdefault(q["zone"], []).append(q)
    cores = [box(*q[0]) for q in region.HERO.values()]; G["inhero"] = lambda g: any(c.contains(g) for c in cores)
# ---- colours and files -------------------------------------------------------------------------------------------------
FLOOR = np.array([2.75, 3.5, 3.45, 4.5, 6, 3])      # storey height by style
def files(): return sorted((WORK / "cells").glob("*.pkl"))
def paint():
    """Styles, walls and roofs of all houses at once: a share of the houses gets each colour, so the shares hold over the region and not cell by cell."""
    import export
    B, at = [], []
    for p in files():
        for k, b in enumerate(pickle.load(open(p, "rb"))["bld"]): B.append({q: b[q] for q in ("id", "tags", "poly", "zt", "zb", "slope")}); at.append((p.stem, k))
    c = np.array([b["poly"].centroid.coords[0] for b in B]); st = np.array([export.style(b) for b in B]); s2 = np.load(RAW / "s2.npy", mmap_mode="r"); export.FAR = WIDE; n = len(B); print(n, "buildings", flush=True)
    q = s2[((WIDE[3] - c[:, 1]) / 10).astype(int), ((c[:, 0] - WIDE[0]) / 10).astype(int)].astype("f4"); red = (q[:, 0] - q[:, 2]) / (q[:, 0] + q[:, 2] + 1); wall, roof, hw, hr = np.zeros((n, 3)), np.zeros((n, 3)), np.zeros(n, bool), np.zeros(n, bool)
    for i, b in enumerate(B):
        v = export.named(b["tags"].get("building:colour")); u = export.named(b["tags"].get("roof:colour"))
        if v: wall[i] = v; hw[i] = True
        if u: roof[i] = u; hr[i] = True
    known = roof.copy(), hr.copy(); export.paint(B, st, c, s2, red, wall, roof, hw, hr); roof[known[1]] = known[0][known[1]]
    # around the centre the page already had colours read off a photograph
    o = np.load(WORK / "ring_colours.npy"); d, k = cKDTree(o[:, :2]).query(c, distance_upper_bound=4); m = np.isfinite(d); wall[m] = (o[k[m], 2:5] / 255) ** 2; roof[m] = (o[k[m], 5:8] / 255) ** 2; print("kept the photograph's colours for", int(m.sum()))
    wall, roof = np.clip(wall, .02, .82), np.clip(roof, .015, .5); R = {}
    for (f, k), s, w, r in zip(at, st, wall, roof): R.setdefault(f, []).append((int(s), np.round(np.sqrt(w) * 255).astype(int), np.round(np.sqrt(r) * 255).astype(int)))
    pickle.dump(R, open(WORK / "paint.pkl", "wb")); print("styles", np.bincount(st))

SMALL = {"garage", "garages", "shed", "boathouse", "carport", "hut", "greenhouse", "cabin", "roof", "outbuilding", "toilets", "kiosk", "service", "farm_auxiliary"}
def low(b):
    """A garage or a hut under a tree got the height of the tree: such small buildings get the height of their kind. None when the survey is believable."""
    t = b["tags"].get("building"); a = b["poly"].area; h = b["zt"] - b["zb"]
    if t in SMALL and a < 140: return {"garage": 3., "garages": 3., "carport": 2.8, "shed": 2.8, "farm_auxiliary": 4.}.get(t, 4.2) if h > (7 if t in ("boathouse", "cabin", "farm_auxiliary") else 5.8) else None
    return 9.5 if a < 70 and h > 11.5 and t not in ("church", "chapel", "tower", "yes", "industrial", "storage_tank", "silo") else None
def houses(B, col, o, wet):
    """Roof corners and surfaces; the page puts up the walls from the outline of each roof. Positions in 1/32 m from the middle of the cell."""
    V, N, F, T, A = [], [], [], [], []
    for b, (st, w, r) in zip(B, col):
        W = b["walls"]; n = len(W)        # wall k runs from outline corner k to the next one of its ring
        v = b["v"]; f = b["f"]; e = v[f].astype("f8"); f = f[np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1e-3]
        if len(v) > 255 or n < 3 or not len(f): SKIP.append(b["id"]); continue
        # a ring ends where a wall does not start at the end of the last one; a face begins where u0 is 0
        first = np.r_[0, np.nonzero(np.hypot(*(W[1:, :2] - W[:-1, 2:4]).T) > .02)[0] + 1]; flag = (W[:, 6] < 1e-3).astype(int); flag[first] |= 2
        q = np.round((v[:, :2] - o) * Q).astype(int); z0 = b["zb"]; cap = low(b) or 250; z = np.clip(np.round((v[:, 2] - z0) * 16), 0, cap * 16).astype(int); z[:n] = np.clip(np.round((W[:, 4] - z0) * 16), 0, cap * 16)
        V.append(np.column_stack([q, z])); N.append((len(v), n, len(f))); F.append(f.astype("u1")); T.append(flag); sea = wet(b["poly"].centroid); A.append((round(z0 * 16), round((z0 - (-2.5 if sea else b["zmin"] - .8)) * 8), st, *w, *r))
    if not V: return {}
    D = np.vstack([np.diff(v, axis=0, prepend=[[0, 0, 0]]) for v in V]); start = np.array([v[0, :2] for v in V]); k = np.cumsum([0] + [len(v) for v in V[:-1]]); D[k, :2] = np.diff(start, axis=0, prepend=[[0, 0]])
    a = np.array(A); from export import split
    return dict(hv=split(D.astype("i2").T.copy()), hn=np.array(N).astype("u1").T.copy() if np.max(N) < 256 else np.array(N).astype("<u2").T.copy(), hf=np.concatenate([f.T.ravel() for f in F]), hk=np.concatenate(T).astype("u1"), hz=split(a[:, 0].astype("i2")), hb=np.clip(a[:, 1], 0, 255).astype("u1"), hc=a[:, 2:].astype("u1").T.copy())
SKIP = []
def pack_one(p):
    from export import split
    import gzip
    SKIP.clear(); R = pickle.load(open(p, "rb")); i, j = R["cell"]; o = np.array([i * C + C // 2, j * C + C // 2]); M = R["mesh"]; w = (i * C, j * C, i * C + C, j * C + C); land = unary_union(hits("land", box(*w))); shapely.prepare(land); A = {}
    ring = np.vstack(M["rings"]); A["o"] = split(np.vstack([np.diff(r[:, :3], axis=0, prepend=[[0, 0, 0]]) for r in M["rings"]]).astype("<i4").T.copy()); A["on"] = np.array([len(r) for r in M["rings"]]).astype("<u2"); A["ok"] = np.packbits(ring[:, 3].astype(bool)); A["v"] = split(np.diff(M["inner"], axis=0, prepend=[[0, 0, 0]]).astype("i2").T.copy()) if len(M["inner"]) else np.zeros((2, 0), "u1")
    A |= houses(R["bld"], PAINT.get(p.stem, []), o, lambda c: not land.contains(c)); A["t"], A["ts"] = R["trees"], R["spot"]
    im = lambda a, q: np.frombuffer(cv2.imencode(".webp", a, [cv2.IMWRITE_WEBP_QUALITY, q])[1].tobytes(), "u1")
    g = R["ground"]; A["g"] = im(g, 72)
    c = sample(G["s2"], WIDE, (w[0] - 20, w[1] - 20, w[2] + 20, w[3] + 20), 204)[..., :3]; A["c"] = im((np.sqrt(np.clip(c / 1e4 * 4, 0, 1)) * 255).astype("u1")[..., ::-1], 84)
    if len(R["lamps"]): l = np.round((R["lamps"][:, :2] - o) * 8).astype("i2"); A["l"] = split(l.T.copy()); A["la"] = np.round(R["lamps"][:, 2] % (2 * np.pi) / (2 * np.pi) * 255).astype("u1")
    r1 = lambda c: [round(float(v), 1) for v in np.array(c).ravel()]
    m = dict(cell=[i, j], lakes=[dict(z=round(z, 2), r=r1(np.array(p.exterior.coords)[:-1] - o), h=[r1(np.array(k.coords)[:-1] - o) for k in p.interiors if Polygon(k).area > 40]) for p, z in R["lakes"] for p in osm.polys(p)], piers=R["piers"], bridges=R["bridges"], boats=[[round(float(v), 2) for v in b] for b in R["boats"]], **(dict(slots=R["mesh"]["slots"]) if R["mesh"].get("slots") else {}))
    h, blob = {}, b""
    for k, a in A.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    q = json.dumps(dict(arrays=h, meta=m), separators=(",", ":")).encode(); q += b" " * (-(len(q) + 4) % 8); z = gzip.compress(np.uint32(len(q)).tobytes() + q + blob, 9); (OUT / f"{p.stem}.bin.gz").write_bytes(z)
    gz = lambda *k: sum(len(gzip.compress(np.ascontiguousarray(A[q]).tobytes(), 9)) for q in k if q in A)
    return p.stem, dict(kb=round(len(z) / 1e3, 1), ground=gz("o", "on", "ok", "v") / 1e3, houses=gz("hv", "hn", "hf", "hk", "hz", "hb", "hc") / 1e3, trees=gz("t", "ts") / 1e3, cover=len(A["g"]) / 1e3, colour=len(A["c"]) / 1e3, meta=len(gzip.compress(q)) / 1e3, n=len(R["bld"]), area=M["area"], skipped=len(SKIP))
PAINT = {}
def pack(names=()):
    ready(); PAINT.update(pickle.load(open(WORK / "paint.pkl", "rb"))); F = [p for p in files() if not names or p.stem in names]; S = {}
    with Pool(4) as p:
        for n, r in p.imap_unordered(pack_one, F, chunksize=4): S[n] = r
    k = ("kb", "ground", "houses", "trees", "cover", "colour", "meta"); print(len(S), "cells", {q: round(sum(r[q] for r in S.values()) / 1e3, 2) for q in k}, "MB; buildings", sum(r["n"] for r in S.values()), "left out", sum(r["skipped"] for r in S.values()))
    if len(names) < 12 and names: [print(n, {a: round(b, 1) for a, b in r.items()}) for n, r in S.items()]
    (WORK / "packed.json").write_text(json.dumps(S))

def churches():
    """Redo only the churches in cells that are already built."""
    out = []
    for p in files():
        R = pickle.load(open(p, "rb")); k = [n for n, b in enumerate(R["bld"]) if sacred(b["tags"])]
        if not k: continue
        i, j = R["cell"]; W = (i * C - 20, j * C - 20, i * C + C + 20, j * C + C + 20); g = grid.Grid(height(W)[0], W, 1); import roofs; roofs.G["dom1"] = grid.Grid(raw("dom", W), W, 1)
        for n in k:
            b = R["bld"][n]; q = church(b["id"], b["tags"], hits_id(b["id"], b["poly"]), g)
            if q: print(p.stem, b["tags"].get("name"), "corners", len(b["v"]), "->", len(q["v"]), "top", round(b["zt"] - b["zb"], 1), "->", round(float(q["v"][:, 2].max()) - q["zb"], 1)); R["bld"][n] = q
            else: print(p.stem, b["id"], b["tags"].get("name"), "kept as it was")
        pickle.dump(R, open(p, "wb")); out.append(p.stem)
    return out
def decks():
    """Redo only the bridges in cells that are already built."""
    out = []
    for p in files():
        R = pickle.load(open(p, "rb"))
        if R["bridges"]: i, j = R["cell"]; R["bridges"] = bridges((i * C, j * C, i * C + C, j * C + C)); pickle.dump(R, open(p, "wb")); out.append(p.stem)
    return out
def hits_id(oid, poly): return next((g for o, _, g in hits("bld", poly) if o == oid), poly)
def main():
    (WORK / "cells").mkdir(exist_ok=True); cmd = sys.argv[1]
    if cmd == "features": return read()
    if cmd == "build":
        todo = [tuple(map(int, a.split(","))) for a in sys.argv[2:]] or region.candidates(); ready(); t0 = time.time(); S = {}
        with Pool(4) as p:
            for k, (ij, r) in enumerate(p.imap_unordered(run, todo)):
                if isinstance(r, str): print("FAILED", ij, r, flush=True); continue
                S["%d_%d" % ij] = r
                if len(todo) < 12 or k % 20 == 0: print(f"{time.time() - t0:.0f}s {k + 1}/{len(todo)}", ij, r, flush=True)
        if len(sys.argv) == 2: (WORK / "stats.json").write_text(json.dumps(S))
        return
    if cmd == "mesh":       # the ground alone, with everything that stands on it kept
        ready(); t0 = time.time()
        with Pool(4) as p:
            for k, r in enumerate(p.imap_unordered(ground, [tuple(map(int, a.split(","))) for a in sys.argv[2:]] or [tuple(map(int, f.stem.split("_"))) for f in files()])):
                if k % 40 == 0 or r[2]: print(f"{time.time() - t0:.0f}s {k + 1}", r, flush=True)
        return
    if cmd == "anew":       # the ground alone, in the published files: for this, features, grade.py and mend.py are enough
        ready(); t0 = time.time(); L = [tuple(map(int, a.split(","))) for a in sys.argv[2:]] or [tuple(map(int, p.name.split(".")[0].split("_"))) for p in sorted(OUT.glob("*_*.bin.gz"), key=lambda p: -p.stat().st_size)]; more = 0
        with Pool(4) as p:
            for k, r in enumerate(p.imap_unordered(tried, L)):
                more += r[3]
                if len(L) < 12 or k % 20 == 0 or r[1]: print(f"{time.time() - t0:.0f}s {k + 1}/{len(L)}", *r, flush=True)
        return print(f"{len(L)} files, {more / 1e6:.2f} MB more")
    if cmd == "decks": ready(); names = decks(); paint(); return pack(names)
    if cmd == "churches":
        ready(); names = churches(); paint(); return pack(names)
    if cmd == "paint": return paint()
    if cmd == "pack": pack(sys.argv[2:])
if __name__ == "__main__": main()
