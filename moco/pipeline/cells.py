"""The 1 km blocks of region.py, from the laser survey, the ground model and the map. Needs mapdata.py, rasters.py and grade.py first.

  python3 cells.py build [i,j ...]  geometry of every block, or of the ones named: work/cells/I_J.pkl
  python3 cells.py paint            house colours, decided over the whole area: work/paint.pkl
  python3 cells.py pack [I_J ...]   data/I_J.bin.gz of the page, one file for each block

Neighbouring blocks share the vertices along their common border, so that no gap can open between them."""
import gzip, json, pickle, sys, time
from multiprocessing import Pool
import cv2, numpy as np, shapely, shapely.affinity, triangle
from pydelatin import Delatin
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as ni
from scipy.spatial import Delaunay, cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
import grid, region
from common import *
from region import WIDE

Q = 32              # vertices sit on a grid of 1/32 m
Z0 = area.Z0        # and their heights are counted from here
PAD = 48            # metres read around a window, more than any filter below reaches
CAR = ("motorway", "trunk", "primary", "secondary", "tertiary", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "unclassified", "residential", "living_street", "road", "service")
ERR = (1.6, .6)     # largest height error of the ground in metres: in open country, and by roads and houses
EVER = .56          # vegetation index in March above which a wood is evergreen
G = {}

# ---- heights ---------------------------------------------------------------------------------------------------------
def raw(n, w):
    """Raster `n` over the window w = (x0, y0, x1, y1), whole metres; NaN where there is no block. `dom` and `rof` have two pixels to a metre."""
    k = 2 if n in ("dom", "rof") else 1; x0, y0, x1, y1 = w; a = np.full(((y1 - y0) * k, (x1 - x0) * k), np.nan, "f4")
    for i in range(x0 // C, (x1 - 1) // C + 1):
        for j in range(y0 // C, (y1 - 1) // C + 1):
            p = RAW / f"{n}_{i}_{j}.npy"
            if not p.exists(): continue
            u0, u1, v0, v1 = max(x0, i * C), min(x1, i * C + C), max(y0, j * C), min(y1, j * C + C)
            a[(y1 - v1) * k:(y1 - v0) * k, (u0 - x0) * k:(u1 - x0) * k] = np.load(p, mmap_mode="r")[(j * C + C - v1) * k:(j * C + C - v0) * k, (u0 - i * C) * k:(u1 - i * C) * k]
    return area.later(a, n, w) if k == 2 and hasattr(area, "later") else a
def roofed(w):
    """Height above ground for the roofs: what the last returns of the laser hit, where the survey tells them apart, so that a tree over a house does not raise its roof."""
    a = raw("rof", w); return np.nan_to_num(np.where(np.isnan(a), raw("dom", w), a))
def surface(w):
    """What the laser met first, in metres above the sea, every half metre."""
    g = fill(raw("dtm", w)); return np.repeat(np.repeat(g, 2, 0), 2, 1) + roofed(w)
def burn(gs, w, res=1.):
    gs = [g for g in gs if g is not None and not g.is_empty]; s = (round((w[3] - w[1]) / res), round((w[2] - w[0]) / res))
    return features.rasterize(gs, s, transform=from_origin(w[0], w[3], res, res)).astype(bool) if gs else np.zeros(s, bool)
def hits(k, g):
    """Features of kind k that touch the geometry g."""
    t, v = G[k]; return [v[i] for i in np.sort(t.query(g, predicate="intersects"))] if v else []
def fill(a):
    bad = ~np.isfinite(a)
    if bad.all(): return np.zeros_like(a)
    if bad.any(): i = ni.distance_transform_edt(bad, return_distances=False, return_indices=True); a = a[i[0], i[1]]
    return a
def water(w, a=None):
    """Height of the water's surface over the window, NaN on dry land. A river's comes from the survey, smoothed along its course; the window has to reach PAD beyond what is used."""
    a = fill(raw("dtm", w)) if a is None else a; out = np.full(a.shape, np.nan, "f4"); W = hits("water", box(*w)); river = burn([g for k, g, _ in W if k == "river"], w)
    if river.any():
        core = ni.binary_erosion(river, iterations=2); lone = river & ~ni.binary_dilation(core, iterations=4); m = (core | lone).astype("f4"); v = cv2.erode(np.where(m > 0, a, 1e4).astype("f4"), np.ones((5, 5), "u1")); v = np.where(m > 0, v, 0)
        s = cv2.GaussianBlur(m, (57, 57), 7); z = cv2.GaussianBlur(v.astype("f4"), (57, 57), 7) / np.maximum(s, 1e-6); out = np.where(river & (s > 1e-5), z, out).astype("f4")
    for k, g, z in W:
        if k != "river": out[burn([g], w)] = z
    return out
def height(w, roads=True):
    """Bare ground over a window: sunk below the surface of the water, roads levelled by grade.py."""
    p = (w[0] - PAD, w[1] - PAD, w[2] + PAD, w[3] + PAD); a = fill(raw("dtm", p)); z = water(p, a); k = np.isfinite(z)
    if k.any(): a = np.where(k, z - np.minimum(cv2.distanceTransform(k.astype("u1"), cv2.DIST_L2, 5) * .4, 1.6), a)
    if roads and (P := G["grade"].pieces(p)):
        r, c = np.nonzero(burn([LineString(q[:, :2]).buffer(q[0, 3] + VERGE) for q in P if len(q) > 1], p)); z = G["grade"].level(np.column_stack([p[0] + c + .5, p[3] - r - .5])); k = np.isfinite(z); a[r[k], c[k]] = z[k]
    if hasattr(area, "ground"): a = area.ground(a, p)
    return a[PAD:-PAD, PAD:-PAD].astype("f4")

def rdp(s, z, tol, gap):
    keep = {0, len(s) - 1}; st = [(0, len(s) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = np.abs(z[a + 1:b] - np.interp(s[a + 1:b], [s[a], s[b]], [z[a], z[b]])) / tol[a + 1:b]; i = int(d.argmax())
        if d[i] > 1 or s[b] - s[a] > gap[a:b + 1].min(): i = i + a + 1 if d[i] > 1 else (a + b) // 2; keep.add(i); st += [(a, i), (i, b)]
    return sorted(keep)
def edge(ax, c, o):
    """The shared border x = c (ax 0) or y = c (ax 1) from o to o + 1000: positions along it and heights, the same whichever side asks."""
    w = (c - 3, o - 2, c + 3, o + C + 2) if ax == 0 else (o - 2, c - 3, o + C + 2, c + 3); h = height(w)
    s = np.arange(0, C + 1); H = grid.Grid(cv2.GaussianBlur(h, (0, 0), .8), w, 1); z = H.at(np.full(len(s), c), o + s) if ax == 0 else H.at(o + s, np.full(len(s), c))
    # exact and close-set on a road, wider apart the farther from one
    q = np.column_stack([np.full(len(s), c), o + s] if ax == 0 else [o + s, np.full(len(s), c)]); v = G["grade"].level(q); z = np.where(np.isfinite(v), v, z); d = G["grade"].beside(q, reach=60.)
    k = rdp(s, z, np.where(d < VERGE + .2, .05, .25), np.where(d < 4.5, 2, np.clip(d * 1.4, 6, 80))); return o + s[k].astype(float), z[k]

# ---- ground mesh -----------------------------------------------------------------------------------------------------
def tin(a, w, err):
    t = Delatin(np.ascontiguousarray(a), max_error=err); v = np.array(t.vertices).reshape(-1, 3)
    return np.column_stack([w[0] + v[:, 0] + .5, w[1] + v[:, 1] + .5, v[:, 2]])      # Delatin's row 0 is the south edge
APART = 6           # metres between the vertices along the edge of a road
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
def shore(w, HG):
    """Vertices along the edge of the water, on the dry side at its level and in the water where the bed has fallen away: x, y and height."""
    out = []; b = box(*w)
    for k, g, _ in hits("water", b):
        if k == "pool": continue
        for d, step in ((.7, 7.), (-3.2, 9.)):
            for p in polys(g.buffer(d)):
                for r in (p.exterior, *p.interiors):
                    if r.length > 12: out.append(shapely.get_coordinates(shapely.line_interpolate_point(r, np.arange(0, r.length, step))))
    q = np.vstack(out) if out else np.zeros((0, 2)); q = q[(q > np.array(w[:2]) + 1.5).all(1) & (q < np.array(w[2:]) - 1.5).all(1)]
    if not len(q): return np.zeros((0, 3))
    dead = {max(e) for e in cKDTree(q).query_pairs(2.2)}; q = np.delete(q, list(dead), 0); return np.column_stack([q, HG.at(*q.T)])
def lines_of(i, j):
    """Border lines a block has vertices on: (axis, value, positions, heights)."""
    x0, y0 = i * C, j * C; return [(0, x0, *edge(0, x0, y0)), (0, x0 + C, *edge(0, x0 + C, y0)), (1, y0, *edge(1, y0, x0)), (1, y0 + C, *edge(1, y0 + C, x0))]
def mesh(i, j, H, L, SH):
    """Vertices only: the page triangulates them itself (Delaunay), which costs no bytes. That works because the outline is split until each of
    its pieces is an edge of that triangulation. Outline vertices come first, ring by ring, with the land on the left."""
    x0, y0 = i * C, j * C; w = (x0, y0, x0 + C, y0 + C); land = box(*w); P = [shapely.geometry.polygon.orient(land)]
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
                    p = qz(p); h = float(HG.at(*(p / Q))[0]) if h is None else h
                    if not R or (R[-1][0], R[-1][1]) != tuple(p): R.append((int(p[0]), int(p[1]), h, l is None))
                    else: R[-1] = (*R[-1][:3], l is None)
            while len(R) > 1 and R[0][:2] == R[-1][:2]: R.pop()
            if len(R) > 2: rings.append(R)
    if not rings: return None
    # inside: fine ground by roads and houses, coarser elsewhere
    a = cv2.GaussianBlur(H, (0, 0), .8); near = burn([LineString(c).buffer(16) for t, c in hits("road", box(*w)) if t["highway"] in CAR or t["highway"] == "cycleway"] + [g.buffer(14) for _, _, g in hits("bld", box(*w))], w)
    A, B = tin(a, w, ERR[0]), tin(a, w, ERR[1]); at = lambda v: near[np.clip((w[3] - v[:, 1]).astype(int), 0, C - 1), np.clip((v[:, 0] - w[0]).astype(int), 0, C - 1)]
    I = np.vstack([A[~at(A)], B[at(B)]])[:, :2]; I = I[G["grade"].beside(I) > VERGE + 2.4]; K = kerbside(w, HG)
    if len(SH): SH = SH[G["grade"].beside(SH[:, :2]) > VERGE + 1.5]; I = I[cKDTree(SH[:, :2]).query(I)[0] > 1.6] if len(SH) else I; K = np.vstack([K, SH])      # and the shores of the water
    I, ZI = np.vstack([K[:, :2], I]), np.r_[K[:, 2], np.full(len(I), np.nan)]; I, k = np.unique(np.round(I * 4).astype(int) * (Q // 4), axis=0, return_index=True); ZI = ZI[k]; shapely.prepare(land)
    def segments(): return np.array([(*R[k][:2], *R[(k + 1) % len(R)][:2]) for R in rings for k in range(len(R))], float)
    s = segments(); ln = shapely.multilinestrings([shapely.linestrings(s.reshape(-1, 2, 2))])[0]; pt = shapely.points(I / Q); k = shapely.contains(land, pt) & (shapely.distance(shapely.affinity.scale(ln, 1 / Q, 1 / Q, origin=(0, 0)), pt) > 1.2); I, ZI = I[k], ZI[k]
    # nothing may stand inside the circle on an outline piece
    T = cKDTree(I); m, r = (s[:, :2] + s[:, 2:]) / 2, np.hypot(*(s[:, 2:] - s[:, :2]).T) / 2; dead = np.unique(np.concatenate([np.array(q, int) for q in T.query_ball_point(m, r + 8)])) if len(I) else np.zeros(0, int); I, ZI = np.delete(I, dead, 0), np.delete(ZI, dead)
    for turn in range(14):
        V = np.array([p[:2] for R in rings for p in R] + I.tolist()); u, inv = np.unique(V, axis=0, return_inverse=True); inv = inv.ravel(); f = Delaunay(u - u[0]).simplices; E = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); E = set((E[:, 0].astype("i8") * len(u) + E[:, 1]).tolist()); k = 0; miss = 0; out = []
        for R in rings:
            S = []
            for q in range(len(R)):
                p, n = R[q], R[(q + 1) % len(R)]; a, b = sorted((inv[k + q], inv[k + (q + 1) % len(R)])); S.append(p)
                if a * len(u) + b in E or a == b: continue
                c = ((p[0] + n[0]) // 2, (p[1] + n[1]) // 2); miss += 1
                if c not in (p[:2], n[:2]): S.append((*c, float(HG.at(c[0] / Q, c[1] / Q)[0]) if p[3] else (p[2] + n[2]) / 2, p[3]))
            k += len(R); out.append(S)
        rings = out
        if not miss: break
    z = np.where(np.isfinite(ZI), ZI, HG.at(I[:, 0] / Q, I[:, 1] / Q)); o = np.array([x0 + C // 2, y0 + C // 2])
    m = lambda x, y: sum(((x >> b & 1) << 2 * b | (y >> b & 1) << 2 * b + 1) for b in range(12)); g = np.argsort(m((I[:, 0] // Q - x0) // 12, (I[:, 1] // Q - y0) // 12), kind="stable"); I, z = I[g], z[g]
    return dict(rings=[np.array([(p[0] - o[0] * Q, p[1] - o[1] * Q, round((p[2] - Z0) * Q), p[3]) for p in R]) for R in rings], inner=np.column_stack([(I - o * Q) // (Q // 4), np.round((z - Z0) * 16)]).astype(int), missed=miss, area=float(sum(p.area for p in P)))


def sheet(w, i, j):
    """The surface of the water as triangles, positions in 1/32 m from the middle of the block. A river is cut into squares of 40 m, so that it can fall along its course."""
    b = box(*w); V, F, K, n = [], [], [], 0; P = (w[0] - PAD, w[1] - PAD, w[2] + PAD, w[3] + PAD); Z = None; o = np.array([i * C + C // 2, j * C + C // 2])
    import homes; own = homes.ground(w); ponds = list(hits("water", b)); level = lambda g: float(G["Z"].at(*np.vstack([np.array(g.exterior.coords), g.representative_point().coords[:]]).T).max()) + .27
    if own: ponds += [("pool", g, level(g)) for q in own["pool"] for g in polys(q) if not any(g.intersects(t) for _, t, _ in ponds)]      # the county knows more pools than the map
    for k, g, z in ponds:
        parts = [g.intersection(b)]
        if k == "river":
            if Z is None: q = water(P); Z = grid.Grid(fill(q), P, 1)
            x0, y0, x1, y1 = [int(v // 40) for v in parts[0].bounds] if not parts[0].is_empty else (0, 0, -1, -1); parts = [parts[0].intersection(box(x * 40, y * 40, x * 40 + 40, y * 40 + 40)) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
        for p in (p for q in parts for p in polys(q)):
            if p.area < .5: continue
            R = [np.array(r.coords)[:-1] for r in (p.exterior, *p.interiors)]; R = [r[np.r_[True, np.hypot(*np.diff(r, axis=0).T) > .05]] for r in R]; R = [r for r in R if len(r) > 2]
            if not R: continue
            q = np.vstack(R); s = []; a = 0
            for r in R: s += [(a + e, a + (e + 1) % len(r)) for e in range(len(r))]; a += len(r)
            d = dict(vertices=q, segments=np.array(s))
            if len(R) > 1: d["holes"] = np.array([Polygon(r).representative_point().coords[0] for r in R[1:]])
            t = triangle.triangulate(d, "p"); v, f = t["vertices"], t["triangles"]; h = Z.at(*v.T) if k == "river" else np.full(len(v), z - (.25 if k == "pool" else 0)); V.append(np.column_stack([np.round((v - o) * Q), np.round((h + .04 - Z0) * Q)])); F.append(f + n); K.append(np.full(len(v), k == "pool", "u1")); n += len(v)
    return (np.vstack(V).astype("i4"), np.vstack(F).astype("i4"), np.concatenate(K)) if V else None

# ---- what lies on the ground -------------------------------------------------------------------------------------------
GREEN = dict(leisure=("park", "garden", "pitch", "playground", "golf_course", "dog_park"), landuse=("grass", "cemetery", "village_green", "recreation_ground", "allotments", "meadow", "farmland", "orchard", "farmyard"), natural=("grassland",), golf=("fairway", "green", "tee", "rough"), amenity=("grave_yard",))
YARD = ("industrial", "commercial", "retail", "railway", "garages", "quarry", "construction")
SD = 24.
def sample(a, b, w, n):
    """Satellite band `a`, which covers the box b at 10 m, over the window w as n x n pixels."""
    k = 3; c0, r0 = (w[0] - b[0]) / 10 - k, (b[3] - w[3]) / 10 - k; m = round((w[2] - w[0]) / 10) + 2 * k; r0, c0 = int(r0), int(c0)
    q = a[max(r0, 0):r0 + m, max(c0, 0):c0 + m].astype("f4")
    if q.shape[:2] != (m, m): q = np.pad(q, [(max(-r0, 0), 0), (max(-c0, 0), 0)] + [(0, 0)] * (q.ndim - 2), mode="edge"); q = np.pad(q, [(0, m - q.shape[0]), (0, m - q.shape[1])] + [(0, 0)] * (q.ndim - 2), mode="edge")
    s = n / (m - 2 * k); M = np.float32([[1 / s, 0, k - .5 + .5 / s], [0, 1 / s, k - .5 + .5 / s]]); return np.dstack([cv2.warpAffine(q[..., e], M, (n, n), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE) for e in range(q.shape[-1])])
def ndvi(a): return (a[..., 3] - a[..., 0]) / (a[..., 3] + a[..., 0] + 1)
def cover(w, nd):
    """Signed distances to the edges of carriageways, paving and grass as one 1024 px picture."""
    import homes; own = homes.ground(w); full = bool(own and own["road"]); b = box(*w).buffer(10); n = 4096 if own else 2048; res = C / n; car, paved, green, gravel, yard = [], [], [], [], []
    for t, c in hits("road", b):
        g = LineString(c); h = t["highway"]; k = width(t)
        if t.get("bridge") or not k: continue
        if own and (full and t.get("footway") in ("sidewalk", "crossing") or t.get("service") == "driveway"): continue      # drawn better by the county
        rough = t.get("surface") in ("ground", "fine_gravel", "gravel", "dirt", "compacted", "earth", "rock", "wood", "grass", "unpaved", "wood", "woodchips", "sand")
        if full and h in CAR and h != "service": car.append(g.buffer(min(k / 2, 2.2)))       # the county has the real outline
        elif h in CAR and not (rough and h == "service"):
            car.append(g.buffer(k / 2))
            if t.get("sidewalk") in ("both", "yes"): paved.append(g.buffer(k / 2 + 1.9))
            elif t.get("sidewalk") in ("left", "right"): paved.append(g.buffer((k / 2 + 1.9) * (1 if t["sidewalk"] == "left" else -1), single_sided=True))
        else: (gravel if rough or h in ("path", "track", "bridleway") else paved).append(g.buffer(k / 2))
    for t, c in hits("rail", b):
        if not t.get("bridge"): gravel.append(LineString(c).buffer(2.4))
    for t, g in hits("area", b):
        if t.get("highway") in ("pedestrian", "footway", "platform") or t.get("place") == "square" or t["kind"] in ("plaza", "platform", "pedestrian") or t.get("man_made") == "quay": paved.append(g)
        elif t["kind"] == "parking" and t.get("parking") in (None, "surface", "street_side", "lane"): car.append(g)
        elif t["kind"] in ("bunker", "sand", "beach"): gravel.append(g)
        elif t["kind"] in ("bare_rock", "scree", "shingle", "track"): gravel.append(g)
        elif any(t.get(k) in v for k, v in GREEN.items()) and t.get("surface") not in ("asphalt", "paving_stones", "sett", "gravel", "fine_gravel", "concrete", "tartan", "acrylic", "hard", "clay"): green.append(g)
        elif t.get("leisure") == "pitch": paved.append(g)
        elif t.get("landuse") in YARD: yard.append(g)
    if own: paved += own["drive"] + own["sidewalk"] + own["walk"] + own["pad"] + own["pool"]; car += own["road"]; green += [g.buffer(16) for g in own["lot"]]
    R = lambda gs: burn(gs, w, res); car, paved, green, gravel, yard = map(R, (car, paved, green, gravel, yard)); nd = cv2.resize(nd, (n, n), interpolation=cv2.INTER_LINEAR)
    grass = (green | (nd > .5)) & ~car & ~paved & ~gravel; car |= yard & (nd < .33) & ~grass & ~paved; paved &= ~car; street = car
    if own: car = car | R(own["dark"] + own["parking"]); paved &= ~car; grass &= ~car
    def sdf(m):
        m = m.astype("u1"); d = np.minimum(cv2.distanceTransform(m, cv2.DIST_L2, 5), 5.3 / res) - np.minimum(cv2.distanceTransform(1 - m, cv2.DIST_L2, 5), 5.3 / res)
        return np.clip(128 + cv2.resize(d * res, (n // 2, n // 2), interpolation=cv2.INTER_AREA) * SD, 0, 255).astype("u1")
    return np.dstack([sdf(grass), sdf(paved), sdf(car)]), street      # blue, green, red: OpenCV's order

TREE = 6.25         # metres: one tree at most in each square of this size
def woods(w, can, bare):
    """For each square: height of its tallest treetop in metres (0: none) and kind (0 leafy, 1 spruce, 2 pine); and where in the square it stands, for trees at the edge of a wood or alone."""
    n = round(C / TREE); sm = cv2.GaussianBlur(can, (0, 0), 1.); pk = (sm == cv2.dilate(sm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))) & (sm > 2.2) & (can > 2.6)
    r, c = np.nonzero(pk); h = np.minimum(cv2.dilate(can, np.ones((3, 3)))[r, c], 40); o = np.argsort(h); r, c, h = r[o], c[o], h[o]; R, K = ((r + .5) / TREE).astype(int), ((c + .5) / TREE).astype(int)
    H = np.zeros((n, n), "f4"); P = np.zeros((n, n), int); H[R, K] = h; P[R, K] = ((r + .5) / TREE % 1 * 8).astype(int) * 8 + ((c + .5) / TREE % 1 * 8).astype(int)     # the tallest is written last
    # evergreen where the ground is as green in March as leafy woods never are; of those, a third are spruces and the rest pines. On open grass March tells nothing, there one tree in eight is evergreen
    rng = np.random.default_rng((w[0] + 10 ** 6) * 7 + w[1]); full = ni.uniform_filter((H > 0).astype("f4"), 5); u = rng.random((n, n)); e = np.where(full > .7, bare + rng.normal(0, .03, (n, n)) > EVER, u < .12) & (H > 4); kind = np.where(e, np.where(rng.random((n, n)) < .34, 1, 2), 0); t = H > 0
    dense = ni.uniform_filter(t.astype("f4"), 3) > .5; code = np.where(t, np.clip(np.round(H), 2, 63).astype(int) | kind << 6, 0).astype("u1"); return code, P


def jhash(a, b):
    """The page's hash(a, b), which places the trees of a dense wood."""
    m = 0xffffffff; h = (np.asarray(a, "i8") * 374761393 + np.asarray(b, "i8") * 668265263) & m; h = ((h ^ h >> 13) * 1274126177) & m; return (h ^ h >> 16) / 4294967296
def clearing(ij, w, code, spot):
    """Keep trunks and crowns off the roads, and trunks off the footpaths: a tree on its own moves within its square if that is enough, any other is left out."""
    n = code.shape[0]; r, c = np.mgrid[0:n, 0:n]; a, b = jhash(ij[0] * 8191 + c, ij[1] * 131071 + r), jhash(r + 77, c + ij[0]); kind, h = code >> 6, code & 63; r0 = np.where(kind == 1, 1.1 + h * .15, 1.3 + h * .19); room = .8 + np.where(h > 11, .3, .6) * r0      # the crown of a tall tree hangs over the road
    walk = [LineString(q).buffer(width(t) / 2 + .4) for t, q in hits("road", box(*w)) if t["highway"] not in CAR or t["highway"] == "service"]; import homes; own = homes.ground(w); walk += [g.buffer(.5) for k in ("road", "drive", "dark", "walk", "sidewalk", "pool") for g in own[k]] if own else []; foot = shapely.STRtree(walk)
    def bad(x, y, m): q = np.column_stack([x, y]); v = G["grade"].beside(q, True) < m; v[foot.query(shapely.points(q), predicate="within")[0]] = True; return v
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
def piers(w):
    b = box(*w); out = []
    for g in hits("pier", b):
        for p in polys(g):
            p = p.simplify(.2); c = p.representative_point()
            if p.area < 5 or not b.contains(c): continue
            q = np.array([c.coords[0]] + [p.exterior.interpolate(s, normalized=True).coords[0] for s in np.linspace(0, 1, 12)]); z = float(np.median(G["Z"].at(*q.T))); out.append(dict(z=round(z + .7, 2), r=np.round(np.array(p.exterior.coords)[:-1], 2).tolist(), h=[]))
    return out
def resample(c, step):
    l = LineString(c); n = max(2, int(l.length / step) + 1); return np.array([l.interpolate(s, normalized=True).coords[0] for s in np.linspace(0, 1, n)])
def deck(z, step):
    """A deck is stiff: the smooth line closest to most of the survey, so that a gap in it (water below) or a lorry on it leaves no mark."""
    n = len(z)
    if n < 4: return np.linspace(z[0], z[-1], n)
    D = np.diff(np.eye(n), 2, axis=0); D = D.T @ D * (45 / step) ** 4 * .02; q = np.linspace(np.median(z[:3]), np.median(z[-3:]), n) if n < 8 else ni.median_filter(z, 7, mode="nearest")
    for _ in range(40): r = z - q; q = np.linalg.solve(np.diag(1 / np.maximum(np.abs(r), .05) ** 1.4 * .05 ** .4 + 1e-6) + D * .05, z / np.maximum(np.abs(r), .05) ** 1.4 * .05 ** .4 + 1e-6 * z)
    return q
def span(c, k, meet=False, kind="rail"):
    """A bridge deck of width k along the line c at the height of the surface model: points every 4 m, and the ground below them. With `meet` the whole deck is tilted so that both ends lie on the ground."""
    p = resample(c, 4); d = np.gradient(p, axis=0); n = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.linalg.norm(d, axis=1), 1e-6)[:, None]; W = (int(p[:, 0].min()) - 24, int(p[:, 1].min()) - 24, int(p[:, 0].max()) + 25, int(p[:, 1].max()) + 25)
    T = grid.Grid(fill(raw("dtm", W)), W, 1); g = T.at(*p.T); D = grid.Grid(surface(W), W, .5); z = np.percentile(np.stack([D.at(*(p + n * o).T) for o in np.linspace(-k * .3, k * .3, 7)]), 25, axis=0)
    # both ends lie on the ground beside the bridge
    if len(z) > 3: z[0], z[-1] = np.clip(z[0], g[0] - .3, g[0] + 1.5), np.clip(z[-1], g[-1] - .3, g[-1] + 1.5)
    if meet: q = deck(z, 4)[1:-1]; q = np.r_[q[0], q, q[-1]]; z = q + np.linspace(g[0] - q[0], g[-1] - q[-1], len(q)); return np.column_stack([p, z, np.minimum(g, z)])
    return np.column_stack([p, grounded(p, np.maximum(deck(z, 4), g + .02), g, kind, T), g])
MAJOR = {"motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link", "rail"}
def grounded(p, z, g, kind, D):
    """The survey sees the trees over a small bridge in the woods, and its deck then stands in their crowns. Such a deck becomes a straight line between its banks: the highest ground (grid D) within 18 m beyond each end, since the map often ends a bridge short of the bank."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; L = s[-1]
    if kind in MAJOR or L > 120 or len(p) < 2: return z
    bank = [D.at(*(a + (a - b) / max(np.hypot(*(a - b)), 1e-6) * np.arange(0, 19, 3)[:, None]).T).max() for a, b in ((p[0], p[1]), (p[-1], p[-2]))]; line = np.interp(s, [0, L], bank); over = (z - line).max()
    # banks so uneven are a hillside beside the bridge
    if abs(bank[0] - bank[1]) > 2 + .2 * L or over < 3 or over < 8 and (L > 25 or (np.abs(np.diff(z)) / np.maximum(np.diff(s), 1)).max() < .15): return np.maximum(z - landing(p, z, D), g + .02)
    return np.maximum(line + .1, g + .02)
ENDS = {}
def landing(p, z, D):
    """How far each point of a deck has to come down so that both ends lie on the bank: up to 2 m at an end, and evenly less towards the other. The bank is the highest ground within 9 m beyond the end. An end where another bridge carries on stays as it is, and so does one that is higher still, such as a ramp."""
    if not ENDS:
        for t, c in pickle.load(open(WORK / "roads.pkl", "rb")):
            if t.get("bridge") not in (None, "no"):
                for q in (c[0], c[-1]): k = tuple(np.round(q[:2], 1)); ENDS[k] = ENDS.get(k, 0) + 1
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; e = []
    for a, b, h in ((p[0], p[1], z[0]), (p[-1], p[-2], z[-1])):
        q = h - D.at(*(a + (a - b) / max(np.hypot(*(a - b)), 1e-6) * np.arange(0, 10, 3)[:, None]).T).max(); e.append(q if .25 < q <= 2 and ENDS.get(tuple(np.round(a, 1)), 0) < 2 else 0)
    return np.interp(s, [0, s[-1]], e)
def reach(q, t, road):
    """A deck that the map ends short of the bank, over the slope, is carried on for up to 9 m to the first place where the ground is as high as its last point, and 2 m more, since the page knows the ground every 2.5 m."""
    if t.get("highway") in ORDER and t["highway"] not in ("cycleway", "footway", "path") and len(q) > 1 and ENDS.get(tuple(np.round(q[-1, :2], 1)), 0) < 2:
        # a road deck lies 3 m over the levelled road, so that no dip of the bank shows between the two
        a, b = q[-1, :2], q[-2, :2]; x = a + (a - b) / max(np.hypot(*(a - b)), 1e-6) * 3; h = float(road.level(x[None])[0])
        if abs(h - q[-1, 2]) < 1: return np.vstack([q, [*x, h + .02, h]])
    if t.get("highway", "rail") in MAJOR or "meet" in t or len(q) < 2 or ENDS.get(tuple(np.round(q[-1, :2], 1)), 0) > 1: return q
    a, b = q[-1, :2], q[-2, :2]; x = a + (a - b) / max(np.hypot(*(a - b)), 1e-6) * np.arange(0, 10)[:, None]; W = (int(x[:, 0].min()) - 4, int(x[:, 1].min()) - 4, int(x[:, 0].max()) + 5, int(x[:, 1].max()) + 5); g = grid.Grid(fill(raw("dtm", W)), W, 1).at(*x.T); r = road.level(x) if t.get("highway") in ORDER else np.full(10, np.nan); g = np.where(np.isfinite(r), r, g); up = np.nonzero(g >= q[-1, 2] - .15)[0]
    k = min(up[0] + 2, 9) if len(up) else 0; return q if not len(up) or up[0] == 0 else np.vstack([q, [*x[k], min(g[k], q[-1, 2] + .1), g[k]]])
def bridges(w):
    """Bridge decks at the height of the surface model. A bridge belongs to the block its middle is in."""
    out = []; b = box(*w); road = G["grade"]
    for t, c in hits("bridge", b):
        g = LineString(c)
        if not b.contains(g.interpolate(.5, normalized=True)) or g.length < 6: continue
        k = width(t) or 3.5; q = span(c, k, "meet" in t, t.get("highway", "rail")); z = road.deck(q[:, :2], 1.) if t.get("highway") in ORDER else np.full(len(q), np.nan); q[:, 2] = np.where(np.isfinite(z), z, q[:, 2]); q = reach(reach(q, t, road)[::-1], t, road)[::-1]; out.append(dict(w=round(float(k + 1.2), 1), k=t.get("highway", "rail"), p=np.round(q[:, :3], 2).tolist(), g=np.round(q[:, 3], 1).tolist()))
    return out + trestles(b)
def trestles(b):
    """Railway bridges that the survey counts as ground: grade.py took them off the road below, and this puts a deck there."""
    U = np.load(WORK / "under.npy"); x0, y0, x1, y1 = b.buffer(40).bounds; U = U[(U[:, 0] > x0) & (U[:, 0] < x1) & (U[:, 1] > y0) & (U[:, 1] < y1)]; out = []; seen = []
    if not len(U): return out
    P = shapely.points(U[:, :2])
    for t, c in hits("rail", b.buffer(40)):
        g = LineString(np.asarray(c)[:, :2]); d = shapely.distance(g, P); near = np.nonzero(d < 5)[0]
        if not len(near): continue
        s = np.sort(shapely.line_locate_point(g, P[near])); z = U[near, 2].max()
        for q in np.split(s, np.nonzero(np.diff(s) > 40)[0] + 1):
            m = g.interpolate((q[0] + q[-1]) / 2)
            if not b.contains(m) or any(m.distance(o) < 2 for o in seen): continue
            seen.append(m); e = np.linspace(max(0, q[0] - 12), min(g.length, q[-1] + 12), 8); xy = shapely.get_coordinates(shapely.line_interpolate_point(g, e)); near_u = U[np.argmin(np.hypot(*(U[:, None, :2] - xy[None]).transpose(2, 0, 1)), 0), 3]
            out.append(dict(w=4.6, k="rail", p=np.column_stack([xy, np.full(8, z)]).round(2).tolist(), g=near_u.round(1).tolist()))
    return out
def lamps(w, car):
    """Street lamps: the mapped ones, and elsewhere one every 42 m along roads mapped as lit, or that run between houses."""
    b = box(*w); T = G["bld"][0]; out = []; n = car.shape[0]; res = C / n; own = np.array([(g.x, g.y) for g in hits("lamp", b.buffer(60))]).reshape(-1, 2); near = cKDTree(own) if len(own) else None; mapped = len(own) > 25
    P = [q for q in G["grade"].pieces(w)]; A = np.vstack([q[:, :2] for q in P]) if P else np.zeros((0, 2)); at = cKDTree(A) if len(A) else None
    for x, y in own:
        if not (w[0] < x < w[2] and w[1] < y < w[3]): continue
        d, k = at.query((x, y)) if at else (99, 0); e = A[k] - (x, y) if d < 25 else (1, 0); out.append((x, y, np.arctan2(e[1], e[0])))
    first = len(out)
    for t, c in hits("road", b):
        h = t["highway"]
        if h not in CAR or t.get("lit") == "no" or t.get("bridge") or h in ("service", "motorway_link", "motorway"): continue
        g = LineString(c)
        if g.length < 25: continue
        s = np.arange(12, g.length, 42.); p = shapely.get_coordinates(shapely.line_interpolate_point(g, s)); q = shapely.get_coordinates(shapely.line_interpolate_point(g, s + 1)); d = q - p; l = np.hypot(*d.T); k = l > .1; p, d, l = p[k], d[k], l[k]
        if t.get("lit") != "yes" and len(p): m = np.bincount(T.query(shapely.points(p), predicate="dwithin", distance=60)[0], minlength=len(p)); p, d, l = p[m > 4], d[m > 4], l[m > 4]
        for i, (a, e, r) in enumerate(zip(p, d, l)):
            o = width(t) / 2 + 1.3; x, y = a[0] - e[1] / r * o, a[1] + e[0] / r * o
            if not (w[0] < x < w[2] and w[1] < y < w[3]) or G["grade"].beside(np.array([[x, y]]), True)[0] < .7 or car[min(n - 1, int((w[3] - y) / res)), min(n - 1, int((x - w[0]) / res))] or len(T.query(Point(x, y), predicate="intersects")) or near and near.query((x, y))[0] < 45: continue
            out.append((x, y, np.arctan2(-(x - a[0]), (y - a[1])) + np.pi / 2))
    out = np.array(out).reshape(-1, 3)
    if len(out) < 2: return out
    dead = {max(q) for q in cKDTree(out[:, :2]).query_pairs(16) if max(q) >= first}; return np.delete(out, list(dead), 0)
def signals(w):
    """Traffic lights: the map puts them on the middle of the road; the mast stands at its right-hand side, seen from the traffic that has to stop, with the arm over the lanes."""
    out = []; b = box(*w); R = [(t, LineString(c)) for t, c in hits("road", b) if t["highway"] in CAR and t["highway"] != "service"]; T = shapely.STRtree([g for _, g in R])
    for p in hits("signal", b):
        k = [i for i in T.query(p, predicate="dwithin", distance=2.)] if R else []
        if not k: continue
        t, g = max((R[i] for i in k), key=lambda q: width(q[0])); s = shapely.line_locate_point(g, p); a, e = [np.array(g.interpolate(v).coords[0]) for v in (max(0, s - 6), min(g.length, s + 6))]; d = e - a; d /= max(np.hypot(*d), 1e-6)
        # towards the nearer end of the piece of road there is the junction, unless the light is mapped on the junction itself
        if t.get("oneway") == "-1" or t.get("oneway") != "yes" and s < g.length / 2: d = -d
        o = width(t) / 2 + 1.1; x, y = p.x + d[1] * o + d[0] * 1.5, p.y - d[0] * o + d[1] * 1.5
        if w[0] < x < w[2] and w[1] < y < w[3] and G["grade"].beside(np.array([[x, y]]), True)[0] > .3: out.append((x, y, np.arctan2(d[0], -d[1]), min(o * (1 if t.get("oneway") == "yes" else .8), 11.)))
    out = np.array(out).reshape(-1, 4)
    if len(out) < 2: return out
    return np.delete(out, list({max(q) for q in cKDTree(out[:, :2]).query_pairs(4)}), 0)

# ---- one block ---------------------------------------------------------------------------------------------------------
def ready(i, j):
    """Read what lies in and around a block."""
    F = pickle.load(open(WORK / "feat" / f"{i}_{j}.pkl", "rb")); geo = dict(bld=lambda v: v[2], bld0=lambda v: v[2], road=lambda v: LineString(v[1]), bridge=lambda v: LineString(v[1]), rail=lambda v: LineString(v[1]), wire=lambda v: v[1], area=lambda v: v[1], water=lambda v: v[1]); G.clear()
    gone = getattr(area, "gone", lambda: ())(); F["bld"] = [v for v in F["bld"] if v[1].get("of", v[0]) not in gone]; F["bld0"] = [v for v in F.get("bld0", []) if v[0] not in gone]      # the outlines of the map, where better ones took their place: no tree grows inside those either
    for k, v in F.items(): G[k] = (shapely.STRtree([geo.get(k, lambda q: q)(q) for q in v]), v)
    G["grade"] = Roads(f"grade/{i}_{j}.npz"); G["s2"] = np.load(RAW / "s2.npy", mmap_mode="r")
def cell(ij):
    t0 = time.time(); i, j = ij; w = (i * C, j * C, i * C + C, j * C + C); b = box(*w); ready(i, j); H = height(w); W = (w[0] - 20, w[1] - 20, w[2] + 20, w[3] + 20); HG = G["Z"] = grid.Grid(height(W), W, 1)
    import roofs
    R = dict(cell=[i, j]); R["mesh"] = mesh(i, j, H, lines_of(i, j), shore(w, HG)); R["water"] = sheet(w, i, j); top = np.nan_to_num(raw("dom", W)); roofs.G.update(dom=grid.Grid(np.repeat(np.repeat(fill(raw("dtm", W)), 2, 0), 2, 1) + roofed(W), W, .5), dtm=HG); B = []
    for oid, t, g in hits("bld", b):
        c = g.centroid
        if not (w[0] <= c.x < w[2] and w[1] <= c.y < w[3]): continue
        for e in (.3, .5, .9, 1.6):        # a coarser roof where the finer one takes too many corners
            q = roofs.build((oid, t, g, e if g.area < 4000 else e + .2))
            if not q or "err" in q or len(q["v"]) <= (255 if g.area < 2500 else 900): break
        if q and "err" not in q: B.append(q)
        elif q: print("roof", oid, q["err"])
    R["bld"] = B; a = lambda n: sample(G["s2"], WIDE, w, n); nd = a(500); R["ground"], car = cover(w, ndvi(nd))
    can = cv2.resize(top, None, fx=.5, fy=.5, interpolation=cv2.INTER_NEAREST); can = np.maximum.reduce([top[q::2, r::2] for q in (0, 1) for r in (0, 1)])[20:-20, 20:-20]
    off = burn([g.buffer(7 if modelled(g) or t.get("name") in getattr(area, "OPEN", ()) else 1) for _, t, g in hits("bld", b.buffer(8)) + hits("bld0", b.buffer(8))] + getattr(area, "clear", lambda: [])() + [LineString(c).buffer(width(t) / 2 + 1.5) for t, c in hits("bridge", b)] + [g for _, g, _ in hits("water", b)] + [g for g in hits("pier", b)], w)
    wire = burn([g.buffer(16 if t["power"] == "line" else 5) for t, g in hits("wire", b)], w); can = np.where(wire, cv2.morphologyEx(np.clip(can, -1, 60).astype("f4"), cv2.MORPH_OPEN, np.ones((3, 3), "u1")), can)
    can = np.where(off, 0, np.clip(can, 0, 45)).astype("f4"); n = round(C / TREE); s = sample(G["s2"], WIDE, w, n); R["trees"], R["spot"], *R["cleared"] = clearing(ij, w, *woods(w, can, (s[..., 5] - s[..., 4]) / (s[..., 5] + s[..., 4] + 1)))
    R["top"] = cv2.resize(H, (C // 10, C // 10), interpolation=cv2.INTER_AREA), cv2.resize(can * (ni.uniform_filter((can > 2).astype("f4"), 9) > .45), (C // 10, C // 10), interpolation=cv2.INTER_AREA)      # for extras.py wide
    R["piers"] = piers(w); R["bridges"] = bridges(w); R["lamps"] = lamps(w, car); R["signals"] = signals(w); R["secs"] = time.time() - t0; return R
def run(ij):
    try: R = cell(ij)
    except Exception: import traceback; return ij, traceback.format_exc()[-1200:]
    p = WORK / "cells" / f"{ij[0]}_{ij[1]}.pkl"; q = p.with_suffix(".part"); pickle.dump(R, open(q, "wb")); q.rename(p)
    return ij, dict(outline=sum(map(len, R["mesh"]["rings"])), verts=len(R["mesh"]["inner"]), missed=R["mesh"]["missed"], bld=len(R["bld"]), flat=sum(q["src"] == "map" for q in R["bld"]), trees=int((R["trees"] > 0).sum()), lost=R["cleared"][1], water=0 if R["water"] is None else len(R["water"][1]), bridges=len(R["bridges"]), lamps=len(R["lamps"]), signals=len(R["signals"]), secs=round(R["secs"], 1))

# ---- colours and files -------------------------------------------------------------------------------------------------
FLOOR = np.array([2.75, 3.5, 3.45, 4.5, 6, 3])      # storey height by style
def files(): return sorted((WORK / "cells").glob("*.pkl"))
# buildings that the page draws from a model of its own (js/landmarks.js): their centres
MODELS = area.MODELS
def modelled(g): c = g.centroid; return any(abs(c.x - x) + abs(c.y - y) < 1 for x, y in MODELS)
# and, by name, those that it draws and that people can walk into: they are not in the blocks at all
def open_model(b): return b["tags"].get("name") in getattr(area, "OPEN", ()) or any(g.contains(b["poly"].centroid) for g in getattr(area, "clear", lambda: [])())
SMALL = {"garage", "garages", "shed", "boathouse", "carport", "hut", "greenhouse", "cabin", "roof", "outbuilding", "toilets", "kiosk", "service", "farm_auxiliary"}
def low(b):
    """A garage or a hut under a tree got the height of the tree: such small buildings get the height of their kind. None when the survey is believable."""
    if "of" in b["tags"]: return None       # a piece of a larger building
    t = b["tags"].get("building"); a = b["poly"].area; h = b["zt"] - b["zb"]
    if t in SMALL and a < 140: return {"garage": 3.4, "garages": 3.4, "carport": 2.8, "shed": 2.8, "farm_auxiliary": 4.}.get(t, 4.2) if h > 6.5 else None
    return 9.5 if a < 70 and h > 11.5 and t not in ("church", "chapel", "tower", "yes", "industrial", "storage_tank", "silo") else None
def houses(B, col, o):
    """Roof corners and surfaces; the page puts up the walls from the outline of each roof. Positions in 1/32 m from the middle of the cell."""
    V, N, F, T, A, O = [], [], [], [], [], []
    for b, (st, w, r) in zip(B, col):
        if open_model(b): continue
        W = b["walls"]; n = len(W)        # wall k runs from outline corner k to the next one of its ring
        v = b["v"]; f = b["f"]; e = v[f].astype("f8"); f = f[np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1e-3]
        if len(v) > 4000 or n < 3 or not len(f): SKIP.append(b["id"]); continue
        # a ring ends where a wall does not start at the end of the last one; a face begins where u0 is 0
        first = np.r_[0, np.nonzero(np.hypot(*(W[1:, :2] - W[:-1, 2:4]).T) > .02)[0] + 1]; flag = (W[:, 6] < 1e-3).astype(int); flag[first] |= 2
        q = np.round((v[:, :2] - o) * Q).astype(int); z0 = b["zb"]; cap = low(b) or 250; z = np.clip(np.round((v[:, 2] - z0) * 16), 0, cap * 16).astype(int); z[:n] = np.clip(np.round((W[:, 4] - z0) * 16), 0, cap * 16)
        V.append(np.column_stack([q, z])); N.append((len(v), n, len(f))); F.append(f.astype("u2")); T.append(flag); A.append((round(z0 * 16), round((z0 - (b["zmin"] - .8)) * 8), st, *w, *r)); O.append(b.get("own", (0,) * 8))
        if modelled(b["poly"]): GONE.append(len(V) - 1)
    if not V: return {}
    D = np.vstack([np.diff(v, axis=0, prepend=[[0, 0, 0]]) for v in V]); start = np.array([v[0, :2] for v in V]); k = np.cumsum([0] + [len(v) for v in V[:-1]]); D[k, :2] = np.diff(start, axis=0, prepend=[[0, 0]])
    a = np.array(A); from paint import split
    return (dict(hx=np.array(O).astype("u1").T.copy()) if np.any(O) else {}) | dict(hv=split(D.astype("i2").T.copy()), hn=np.array(N).astype("u1").T.copy() if np.max(N) < 256 else np.array(N).astype("<u2").T.copy(), hf=(lambda q: q.astype("u1") if q.max() < 256 else q.astype("<u2"))(np.concatenate([f.T.ravel() for f in F])), hk=np.concatenate(T).astype("u1"), hz=split(a[:, 0].astype("i2")), hb=np.clip(a[:, 1], 0, 255).astype("u1"), hc=a[:, 2:].astype("u1").T.copy())
SKIP, GONE, PAINT = [], [], {}
def pack_one(p):
    from paint import split
    SKIP.clear(); GONE.clear(); R = pickle.load(open(p, "rb")); i, j = R["cell"]; o = np.array([i * C + C // 2, j * C + C // 2]); M = R["mesh"]; w = (i * C, j * C, i * C + C, j * C + C); A = {}
    ring = np.vstack(M["rings"]); A["o"] = split(np.vstack([np.diff(r[:, :3], axis=0, prepend=[[0, 0, 0]]) for r in M["rings"]]).astype("<i4").T.copy()); A["on"] = np.array([len(r) for r in M["rings"]]).astype("<u2"); A["v"] = split(np.diff(M["inner"], axis=0, prepend=[[0, 0, 0]]).astype("i2").T.copy())
    import homes; bld, col, more = homes.apply(p.stem, R["bld"], PAINT.get(p.stem, [])); A |= houses(bld, col, o)
    if more: A["hq"] = split(np.array([["dpgc".index(k), *np.round((np.array(q[:2]) - o) * Q), round(q[2] * 16), round(q[3] % (2 * np.pi) * 5000 - 16000), *np.round(np.array((list(q[4:]) + [0, 0, 0])[:3]) * 100)] for k, *q in more]).astype("<i2").T.copy())
    A["t"], A["ts"] = R["trees"], R["spot"]; im = lambda a, q: np.frombuffer(cv2.imencode(".webp", a, [cv2.IMWRITE_WEBP_QUALITY, q])[1].tobytes(), "u1"); A["g"] = im(R["ground"], 70 if more else 62)
    c = sample(np.load(RAW / "s2.npy", mmap_mode="r"), WIDE, (w[0] - 20, w[1] - 20, w[2] + 20, w[3] + 20), 104)[..., :3]; A["c"] = im((np.sqrt(np.clip(c / 1e4 * 4, 0, 1)) * 255).astype("u1")[..., ::-1], 84)
    if len(R["lamps"]): l = np.round((R["lamps"][:, :2] - o) * 8).astype("i2"); A["l"] = split(l.T.copy()); A["la"] = np.round(R["lamps"][:, 2] % (2 * np.pi) / (2 * np.pi) * 255).astype("u1")
    if len(R["signals"]): s = R["signals"]; A["s"] = split(np.round((s[:, :2] - o) * 8).astype("i2").T.copy()); A["sa"] = np.round(s[:, 2] % (2 * np.pi) / (2 * np.pi) * 255).astype("u1"); A["sr"] = np.round(s[:, 3] * 16).astype("u1")
    if R["water"] is not None: v, f, k = R["water"]; A["wk"] = k; A["wv"] = split(np.diff(v, axis=0, prepend=[[0, 0, 0]]).astype("<i4").T.copy()); A["wf"] = split(np.diff(f.ravel(), prepend=0).astype("<i4"))
    import marks
    if L := marks.lines(i, j): A["mp"] = split(np.vstack([np.diff(np.round((q[3] - o) * 16), axis=0, prepend=[[0, 0]]) for q in L]).astype("<i2").T.copy()); A["mn"] = np.array([len(q[3]) for q in L]).astype("<u2"); A["mk"] = np.array([[q[0], q[1], min(255, round(q[2] * 8))] for q in L]).astype("u1").T.copy()
    m = dict(cell=[i, j], piers=R["piers"], bridges=R["bridges"]) | (dict(gone=list(GONE)) if GONE else {}); h, blob = {}, b""
    for k, a in A.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    q = json.dumps(dict(arrays=h, meta=m), separators=(",", ":")).encode(); q += b" " * (-(len(q) + 4) % 8); z = gzip.compress(np.uint32(len(q)).tobytes() + q + blob, 9, mtime=0); (PACK / f"{p.stem}.bin.gz").write_bytes(z)
    gz = lambda *k: sum(len(gzip.compress(np.ascontiguousarray(A[q]).tobytes(), 9)) for q in k if q in A) / 1e3
    return p.stem, dict(kb=round(len(z) / 1e3, 1), ground=gz("o", "on", "v"), houses=gz("hv", "hn", "hf", "hk", "hz", "hb", "hc", "hx", "hq"), trees=gz("t", "ts"), cover=len(A["g"]) / 1e3, colour=len(A["c"]) / 1e3, water=gz("wv", "wf"), paint=gz("mp", "mn", "mk"), n=len(R["bld"]), skipped=len(SKIP))
def pack(names=()):
    PAINT.update(pickle.load(open(WORK / "paint.pkl", "rb"))); F = [p for p in files() if not names or p.stem in names]; S = {}
    with Pool(4) as p:
        for n, r in p.imap_unordered(pack_one, F, chunksize=4): S[n] = r
    print(len(S), "blocks", {q: round(sum(r[q] for r in S.values()) / 1e3, 2) for q in ("kb", "ground", "houses", "trees", "cover", "colour", "water", "paint")}, "MB; buildings", sum(r["n"] for r in S.values()), "left out", sum(r["skipped"] for r in S.values()))
    if len(S) < 12: [print(n, {a: round(b, 1) for a, b in r.items()}) for n, r in S.items()]
from mapdata import FOOT, WID, polys, width
from grade import ORDER, VERGE, Roads
if __name__ == "__main__":
    (WORK / "cells").mkdir(exist_ok=True); cmd, *a = sys.argv[1:]
    if cmd == "build":
        todo = [tuple(map(int, q.split(","))) for q in a if "," in q] or [k for k in region.candidates() if "all" in a or not (WORK / "cells" / f"{k[0]}_{k[1]}.pkl").exists()]; t0 = time.time(); S = {}
        with Pool(int(os.environ.get("JOBS", 4)), maxtasksperchild=40) as p:
            for k, (ij, r) in enumerate(p.imap_unordered(run, todo)):
                if isinstance(r, str): print("FAILED", ij, r, flush=True); continue
                S["%d_%d" % ij] = r
                if len(todo) < 12 or k % 20 == 0: print(f"{time.time() - t0:.0f}s {k + 1}/{len(todo)}", ij, r, flush=True)
        f = WORK / "stats.json"; f.write_text(json.dumps((json.loads(f.read_text()) if f.exists() else {}) | S))
    elif cmd == "paint": import paint; paint.run()
    elif cmd == "pack": pack(a)
