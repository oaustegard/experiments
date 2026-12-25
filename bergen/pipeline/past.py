"""Flatøy as it was in 1931, 1947, 1984 and 1996: what has to change in today's scene. Run it with AREA=flatoy.
Reads drives.json (the homes on the island and the ways to them that OpenStreetMap lacks, by drives.py), past.json (which houses stood, the lost ones, the old roads, all checked against dated maps, the building register and the aerial photographs of 1996; past_sources.py
reads the register again and compares), past_woods.png (woods on the maps of 1931 and 1984) and the files of today's Flatøy that the page uses.
Writes data/flatoy/past/YEAR.bin.gz (which buildings to leave out, the lost buildings, the ground under later roads and quays, trees, walls, roads, boats and bridges), YEARa.webp and
YEARb.webp (the two ground pictures), YEARm.jpg (colour from above), and data/flatoy/past/cells.json, the age of every house in the squares around.
Known limits: a lost house has the plain shape of its kind at the place of its map symbol, so it can be 10 to 20 m off; the ground under the later main road is a smooth surface between
the two sides of the road; the look of each house is today's."""
import math, json, sys
import cv2, numpy as np, pickle, shapely, shapely.ops
from scipy.sparse.csgraph import dijkstra
from scipy import ndimage as ni, sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, box
import drives, export
from common import *
from trim import join, unpack
DST = OUT / "past"; OLD = (1931, 1947); X0, Y1 = CORE[0], CORE[3]; N = 3200; E = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
T = json.loads((HERE / "past.json").read_text()); S = json.loads((OUT / "scene.json").read_text()); WOODS = cv2.imread(str(HERE / "past_woods.png"))
A, META = unpack(OUT / "buildings.bin.gz"); H, HM = unpack(OUT / "height.bin.gz"); TR, TM = unpack(OUT / "trees.bin.gz"); GA, GB = (cv2.imread(str(OUT / f"ground{k}.webp")) for k in "AB"); PIC = cv2.imread(str(OUT / "mid.jpg"))
LAND = np.unpackbits(H["land"]).reshape(N, N) > 0; SOLID = np.unpackbits(H["solid"]).reshape(N, N) > 0; Z = np.cumsum(join(H["core"], "<i2").reshape(1600, 1600), 1, dtype="i2") / 50.
px = lambda p: np.column_stack([(np.asarray(p, float)[:, 0] - X0), Y1 - np.asarray(p, float)[:, 1]])

def footprints(only=None):
    """The outline of every building on the page, or of those with the numbers in `only`, from its roof."""
    n = len(A["zb"]); p = join(A["p"], "<i2").reshape(3, -1); b = np.cumsum(join(A["b"], "<i4")); i = join(A["i"], "<i4"); L = [[] for _ in range(n)]
    for ox, oy, _, v0, _, i0, ic, *_ in META["tiles"]:
        t = v0 + np.cumsum(i[i0:i0 + ic]).reshape(-1, 3)
        for q in t: L[b[q[0]]].append(shapely.Polygon([(ox + p[0, k] / 80, oy + p[1, k] / 80) for k in q]))
    return [shapely.union_all([q.buffer(.05) for q in t if q.area > .01]).buffer(-.05) if t and (only is None or k in only) else Point(0, 0).buffer(.1) for k, t in enumerate(L)]
def raster(gs, grow=0.):
    m = np.zeros((N, N), "u1")
    for g in gs:
        g = g.buffer(grow) if grow else g
        for q in (g.geoms if hasattr(g, "geoms") else [g]):
            if not q.is_empty: cv2.fillPoly(m, [np.round(px(q.exterior.coords) * 16 - 8).astype(int)], 1, shift=4)
    return m > 0
def height(z, x, y):
    u, v = (np.asarray(x) - X0) / 2 - .5, (Y1 - np.asarray(y)) / 2 - .5; return ni.map_coordinates(z, [np.atleast_1d(v), np.atleast_1d(u)], order=1, mode="nearest")
def smooth(p, step=4., snap=True):
    """An old road: drawn by hand from the map, moved onto the road or path that is there today where one runs within 11 m, and rounded."""
    l = LineString(p); q = np.array([l.interpolate(s).coords[0] for s in np.linspace(0, l.length, max(3, int(l.length / step)))])
    a = shapely.points(q); k = NOW.query_nearest(a, max_distance=11, all_matches=False); d = np.zeros_like(q); w = np.zeros(len(q))
    for i, j in k.T if snap else []: g = LINES[j]; c = g.interpolate(g.project(a[i])); d[i] = [c.x - q[i, 0], c.y - q[i, 1]]; w[i] = 1
    f = lambda v: ni.gaussian_filter1d(v, 4, mode="nearest"); q = q + np.column_stack([f(d[:, 0]), f(d[:, 1])]) * np.clip(f(w), 0, 1)[:, None]; e = q[[0, -1]].copy(); q = np.column_stack([ni.gaussian_filter1d(q[:, k], 1.6, mode="nearest") for k in (0, 1)]); q[[0, -1]] = e; return q

# ---- the ground before the main road and the quays ----
def before(zone, sea, z):
    """Heights where `zone` is true, a membrane stretched between its edges; -3 m in `sea`. Both on the 2 m grid."""
    new = z.copy(); new[sea] = -3; m = zone & ~sea; m[[0, -1]] = m[:, [0, -1]] = False; k = -np.ones(m.shape, int); r, c = np.nonzero(m); n = len(r); k[r, c] = np.arange(n); rows, cols, val, rhs = [np.arange(n)], [np.arange(n)], [np.zeros(n)], np.zeros(n); dia = np.zeros(n)
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        q = k[r + dr, c + dc]; h = new[r + dr, c + dc]; wet = (q < 0) & (h < .3); inn = q >= 0; dia += ~wet; rows.append(np.nonzero(inn)[0]); cols.append(q[inn]); val.append(-np.ones(inn.sum())); rhs += np.where(~inn & ~wet, h, 0)      # the shore keeps its height: the sea floor does not pull it down
    val[0] = np.maximum(dia, 1); new[r, c] = spsolve(sparse.csr_matrix((np.concatenate(val), (np.concatenate(rows), np.concatenate(cols))), (n, n)), rhs); new[m] = np.maximum(new[m], .7); return new

# ---- quays ----
def quays(y, stand):
    """Which of today's quays stood in a year. The ferry quay on the west side and a boat quay on the east side always (newspaper notices of 1928 to 1995 name both); in 1931 the
    eastern one is at the plot called Gamlebryggen (the old quay), `east` in past.json, since the road to today's quay is on the map of 1947 but not on that of 1931. In 1984 and 1996 also the quays that touch a building of that year, but not the long one at the pump works:
    in 2001 the works still wanted to ship from the old ferry quay."""
    Q = {q.get("name", i): q for i, q in enumerate(S["piers"]) if q["r"][0][0] > -3200}
    if y in OLD: wood = lambda q: {k: v for k, v in q.items() if k != "c"}; return [wood(Q["ferry"]), T["east"] if y == 1931 else wood(Q["boats"])]
    G = shapely.union_all([g for g, s in zip(FEET, stand) if s]); return [q for k, q in Q.items() if k in ("ferry", "boats", "leftover") or not q.get("traced") or k != "works" and q["z"] > .6 and shapely.Polygon(q["r"]).distance(G) < 2]

# ---- lost buildings ----
KIND = dict(house=(9.5, 7.5, 3.3, 6.9, 0, 110), farmhouse=(12, 7.5, 4.2, 7.9, 1, 140), school=(15, 8.5, 4.4, 8.6, 1, 140), small=(8, 6, 2.6, 5.6, 0, 110), barn=(15, 8, 4.0, 7.6, 5, 120), boathouse=(7.5, 4.8, 2.3, 4.6, 5, 120), shed=(5, 4, 2.2, 3.8, 5, 120), hangar=(34, 24, 7.5, 11.5, 5, 120), hall=(24, 11, 4.5, 7.6, 5, 120))      # length, width, eaves, ridge, how the page draws the walls (0 a house, 1 an older house, 5 a shed), storey height x 40
WALL = dict(house=[(.76, .74, .70), (.74, .73, .69), (.55, .42, .22), (.70, .66, .52)], barn=[(.33, .055, .035), (.24, .21, .17), (.30, .05, .03)], hangar=[(.30, .29, .27)]); ROOF = [(.085, .088, .098), (.075, .08, .09), (.10, .105, .115)]; TILE = (.27, .085, .045)
def extras(L):
    """The page's building file for a list of (kind, x, y, length, width, angle, base, lowest ground)."""
    n = len(L); tiles = {}; P, B, W, WB, I, meta = [], [], [], [], [], []; out = dict(zb=[], zmin=[], zt=[], fh=[], style=[], wall=[], roof=[])
    for b, (kind, x, y, l, w, ang, z, low) in enumerate(L):
        eave, ridge, style, fh = KIND[kind][2:]; h = int(abs(x * 7.3 + y * 3.1)); c = WALL["hangar" if kind in ("hangar", "hall") else "barn" if kind in ("barn", "boathouse", "shed") else "house"]; out["zb"].append(z * 20); out["zmin"].append((low - .4) * 20); out["zt"].append((z + ridge) * 20); out["fh"].append(fh); out["style"].append(style)
        out["wall"].append(np.sqrt(c[h % len(c)]) * 255); out["roof"].append(np.sqrt(TILE if h % 5 == 0 and kind not in ("hangar", "hall") else ROOF[h % 3]) * 255); tiles.setdefault((np.floor(x / 400) * 400 + 200, np.floor(y / 400) * 400 + 200), []).append(b)
    v0 = i0 = w0 = 0
    for (ox, oy), ids in tiles.items():
        oz = round(float(np.mean([L[b][6] for b in ids])) + 4, 1); p, ix, ws = [], [], []
        for b in ids:
            kind, x, y, l, w, ang, z, low = L[b]; eave, ridge = KIND[kind][2:4]; u, v = np.array([np.cos(ang), np.sin(ang)]), np.array([-np.sin(ang), np.cos(ang)]); at = lambda s, t: np.array([x, y]) + u * s + v * t - [ox, oy]; o = .35; dz = (ridge - eave) / (w / 2) * o; k = len(p)
            for s in (-l / 2 - o, l / 2 + o): p += [(*at(s, -w / 2 - o), z + eave - dz - oz, b), (*at(s, 0), z + ridge - oz, b), (*at(s, w / 2 + o), z + eave - dz - oz, b)]
            n1 = len(p); p += [p[k + 1], p[k + 4]]; ix += [k, k + 3, k + 4, k, k + 4, k + 1, n1, n1 + 1, k + 5, n1, k + 5, k + 2]      # each slope has corners of its own along the ridge, so that it is flat
            q = [at(-l / 2, -w / 2), at(l / 2, -w / 2), at(l / 2, 0), at(l / 2, w / 2), at(-l / 2, w / 2), at(-l / 2, 0)]; t = [eave, eave, ridge, eave, eave, ridge]
            for j, (u0, wide) in enumerate(((0, l), (0, w), (w / 2, w), (0, l), (0, w), (w / 2, w))): r = (j + 1) % 6; ws.append((*q[j], *q[r], z + t[j] - oz, z + t[r] - oz, u0, wide, b))
        p, ws = np.array(p), np.array(ws); z0, z1 = min(L[b][7] for b in ids) - 1, max(L[b][6] + 12 for b in ids); meta.append([float(ox), float(oy), oz, v0, len(p), i0, len(ix), w0, len(ws), float(z0), float(z1)]); P.append(p); I.append(np.array(ix)); W.append(ws); v0 += len(p); i0 += len(ix); w0 += len(ws)
    P, W = np.vstack(P), np.vstack(W); q = lambda v: np.round(v).astype("<i2"); f = export.split
    a = dict(p=f(q(P[:, :3].T * 80).ravel()), i=f(np.concatenate([export.delta(i) for i in I])), b=f(export.delta(P[:, 3].astype("i4"))), w=f(q(W[:, :8].T * 80).ravel()), wb=f(export.delta(W[:, 8].astype("i4"))))
    a |= {k: np.array(out[k]).round().astype("<i2") for k in ("zb", "zmin", "zt")} | {k: np.array(out[k]).astype("u1") for k in ("fh", "style")} | {k: np.array(out[k]).round().astype("u1").T.copy() for k in ("wall", "roof")}; return {"x_" + k: v for k, v in a.items()}, meta

def place(L, z, lines, stand):
    """Give each lost building an angle, a level and, for the barns that the maps do not show, a place beside the farmhouse."""
    done = list(stand); out = []; road = shapely.STRtree(lines) if lines else None; gx, gy = np.gradient(ni.gaussian_filter(z, 4)); near = shapely.union_all(lines).buffer(2.4) if lines else Point(0, 0)
    def turn(x, y):
        if road is not None:
            j = road.query_nearest(Point(x, y), max_distance=45)
            if len(j): g = lines[j[0]]; s = g.project(Point(x, y)); a, b = g.interpolate(max(0, s - 6)), g.interpolate(s + 6); return np.arctan2(b.y - a.y, b.x - a.x)
        r, c = int((Y1 - y) / 2), int((x - X0) / 2); r, c = min(max(r, 0), 1599), min(max(c, 0), 1599); return np.arctan2(gy[r, c], gx[r, c])       # long side along the slope
    shape = lambda x, y, l, w, a: shapely.affinity.translate(shapely.affinity.rotate(box(-l / 2, -w / 2, l / 2, w / 2), a, origin=(0, 0), use_radians=True), x, y)
    for kind, x, y, l, w, src, _, *more in sorted(L, key=lambda q: (q[5] == "assumed", q[5] == "map")):
        d = KIND[kind]; l, w = max(l or d[0], w or d[1]), min(l or d[0], w or d[1]); a = more[0] if more else turn(x, y); best = None
        for r in ([0, 4, 8, 12, 16, 20, 24] if src != "assumed" else [22, 27, 32, 38]):
            for t in np.arange(0, 6.28, .52 if r else 7):
                u, v = x + r * np.cos(t), y + r * np.sin(t); g = shape(u, v, l, w, a); c = np.array(g.exterior.coords)[:4]; h = height(z, c[:, 0], c[:, 1])
                if not (CORE[0] + 8 < u < CORE[2] - 8 and CORE[1] + 8 < v < CORE[3] - 8) or (h.min() < .5 and kind not in ("boathouse", "hangar", "hall")) or g.intersects(near) and kind != "hangar" or any(g.distance(q) < 2.5 for q in done): continue
                s = r * .25 + np.ptp(h)
                if best is None or s < best[0]: best = (s, u, v, g, h)
            if best and src != "assumed" and best[0] < 4: break
        if best is None: print("   no room for", kind, x, y); continue
        _, u, v, g, h = best; done.append(g); base = max(.9, float(h.max()) + .15); out.append((kind, u, v, l, w, a, base, float(min(h.min(), base - .3)))); SHAPES.append(g)
    return out

def network(houses):
    """Which of today's side roads and drives were needed: the shortest way from every house to a main road. Returns the needed and the other pieces of road.
    Footpaths do not count: a house is reached by the road that leads to it today, also where a path is shorter."""
    W = [np.asarray(g.coords) for g in DRIVEN]; ids = {}; key = lambda q: ids.setdefault((round(q[0], 1), round(q[1], 1)), len(ids)); e = [(key(a), key(b), np.hypot(*(a - b)), k, j) for k, w in enumerate(W) for j, (a, b) in enumerate(zip(w[:-1], w[1:]))]; n = len(ids)
    hub = [i for i, q in enumerate(ids) if MAIN.distance(Point(q)) < 14]; m = sparse.csr_matrix((np.maximum([q[2] for q in e], .1), ([q[0] for q in e], [q[1] for q in e])), (n, n)); _, back, _ = dijkstra(m, directed=False, indices=hub, return_predecessors=True, min_only=True)
    seg = [LineString([W[k][j], W[k][j + 1]]) for *_, k, j in e]; tree = shapely.STRtree(seg); used = set(); at = {}
    for t, q in enumerate(e): at[frozenset(q[:2])] = t
    for g in houses:
        for t in tree.query_nearest(g.centroid, max_distance=60)[:1]:
            used.add(int(t)); i = e[t][0] if back[e[t][0]] != e[t][1] else e[t][1]
            while back[i] >= 0: used.add(at[frozenset((i, int(back[i])))]); i = int(back[i])
    return [g for t, g in enumerate(seg) if t in used], [g for t, g in enumerate(seg) if t not in used]
def sdf(m, clip=5.3, s=1):
    k = clip; m = m.astype("u1"); d = np.minimum(cv2.distanceTransform(m, cv2.DIST_L2, 5) - .5 * m, k) - np.minimum(cv2.distanceTransform(1 - m, cv2.DIST_L2, 5) - .5 * (1 - m), k); return np.clip(128 + d * 24, 0, 255).astype("u1")
def gravel84():
    """Flatøy in 1984: every road is gravel by local account, but for the main road and parts of the west side, with an outline that is a guess. In June 1996 the tracks around the barn at Østergården still were, on a photograph."""
    return raster([shapely.Polygon([(-3050, 14700), (-1480, 14700), (-1480, 17130), (-3050, 17130)])]) & ~raster([shapely.Polygon(T["paved1984"])])
def farm_roads(y, lines, paths, keep):
    """Gravel roads to the farms, which the maps of 1931 and 1947 leave out: the lane past the barn at Østergården, footpaths of the map that end at a farm, and for other farms the easiest way over the ground to the nearest road."""
    farms = [Point(q[1], q[2]) for q in T["symbols"][str(y)] if q[0] == "farm" and q[2] > 15000 and q[1] < -1800 and math.hypot(q[1] + 2030, q[2] - 15916) > 40] + [Point(-2024, 15905)]; wide = [g for g in paths if any(g.distance(p) < 32 and LINES_END(g, p) for p in farms)]; paths = [g for g in paths if g not in wide]
    for g in [LineString(smooth(T["roads1984"][-1], 3., False))] + wide:      # each end that stops just short of a road is led on to it
        q = [*g.coords]; ends = [shapely.ops.nearest_points(shapely.union_all(lines), Point(e))[0] for e in (q[0], q[-1])]; near = [2 < e.distance(Point(k)) < 32 for e, k in zip(ends, (q[0], q[-1]))]; lines = lines + [LineString([ends[0].coords[0]] * near[0] + q + [ends[1].coords[0]] * near[1])]
    h = ni.gaussian_filter(Z.astype("f8"), 1.5); gy, gx = np.gradient(h, 2.); cost = 1 + (np.hypot(gx, gy) * 9) ** 2
    small = lambda m: cv2.resize(m.astype("f4"), (1600, 1600), interpolation=cv2.INTER_AREA) > .3; cost[small(~LAND)] = 1e4; cost[small(raster([g.buffer(3) for g in keep] + [Point(q[1], q[2]).buffer(8) for q in T["lost"].get(str(y), [])]))] += 200; cell = lambda p: (int((Y1 - p.y) / 2), int((p.x - X0) / 2))
    for p in sorted(farms, key=lambda p: min(g.distance(p) for g in lines)):
        if min(g.distance(p) for g in lines) < 24: continue
        a, b = cell(p); r0, c0 = max(a - 200, 0), max(b - 200, 0); k = cost[r0:r0 + 400, c0:c0 + 400]; n, m = k.shape; at = np.arange(n * m).reshape(n, m); goal = small(raster([g.buffer(2) for g in lines]))[r0:r0 + 400, c0:c0 + 400]; e = []
        for u, v, d in ((np.s_[:, :-1], np.s_[:, 1:], 1), (np.s_[:-1], np.s_[1:], 1), (np.s_[:-1, :-1], np.s_[1:, 1:], 2 ** .5), (np.s_[:-1, 1:], np.s_[1:, :-1], 2 ** .5)): e.append((at[u].ravel(), at[v].ravel(), ((k[u] + k[v]) / 2 * d).ravel()))
        u, v, d = (np.concatenate(c) for c in zip(*e)); far, prev = dijkstra(sparse.csr_matrix((d, (u, v)), (n * m, n * m)), directed=False, indices=at[a - r0, b - c0], return_predecessors=True); t = int(np.where(goal.ravel(), far, np.inf).argmin()); q = [t]
        while prev[q[-1]] >= 0: q.append(int(prev[q[-1]]))
        q = np.array([divmod(t, m) for t in q[::-1]]) + [r0, c0]
        q = np.column_stack([X0 + q[:, 1] * 2 + 1, Y1 - q[:, 0] * 2 - 1]).astype(float); q = np.column_stack([ni.gaussian_filter1d(q[:, k], 4, mode="nearest") for k in (0, 1)]); g = LineString(q); g = shapely.ops.substring(g, min(9, g.length / 3), g.length)
        print("   road to the farm at", round(p.x), round(p.y), round(g.length), "m"); lines.append(g)
    return lines, paths


# the barn at Østergården has axes of its own: u along it, towards the road of today, v across it, in metres from its middle
BARN = lambda x, y: ((x + 2012.6) * math.cos(.843) + (y - 15852.4) * math.sin(.843), (y - 15852.4) * math.cos(.843) - (x + 2012.6) * math.sin(.843)); FLOOR, YARD = 33.3, 4.6
OUT_ = lambda uv: [(-2012.6 + a * math.cos(.843) - b * math.sin(.843), 15852.4 + a * math.sin(.843) + b * math.cos(.843)) for a, b in uv]
SPUR = OUT_([(-7.2, 22), (-11.5, 17.5), (-14.6, 12), (-15.6, 6), (-15, .8)])


def level(z, roads, hold, room, fixed=(), pin=None):
    """Make roads level from side to side and even along their length, the way they were built: rock and earth cut away on the upper side, the lower side built up. `hold` is ground that
    stays as it is, but for the road itself where `room` is true, `fixed` earlier results that these roads join. Returns the heights and (line, distances, heights) of each road."""
    out = list(fixed); lo = np.full(z.shape, -1e3); hi = np.full(z.shape, 1e3); best = np.full(z.shape, 1e3); mid = z.copy(); gx, gy = X0 + np.arange(1600) * 2 + 1, Y1 - np.arange(1600) * 2 - 1
    for g in roads:
        s = np.linspace(0, g.length, max(4, int(g.length / 2))); q = shapely.get_coordinates(shapely.line_interpolate_point(g, s)); h = height(z, q[:, 0], q[:, 1]); w = np.ones(len(s))
        for f, t, k in out:
            d = shapely.distance(f, shapely.points(q)) < 2.6; h[d] = np.interp(shapely.line_locate_point(f, shapely.points(q[d])), t, k); w[d] = 1e3
        if pin is not None: d, k = pin(q); h[d] = k[d]; w[d] = 1e3
        D = sparse.diags([1., -2., 1.], [0, 1, 2], shape=(len(s) - 2, len(s))); h = spsolve((sparse.diags(w) + 400. * D.T @ D).tocsc(), w * h); out.append((g, s, h))
        x0, y0, x1, y1 = g.bounds; c = np.nonzero((gx > x0 - 16) & (gx < x1 + 16))[0]; r = np.nonzero((gy > y0 - 16) & (gy < y1 + 16))[0]; C, R = (v.ravel() for v in np.meshgrid(c, r)); p = shapely.points(gx[C], gy[R]); d = shapely.distance(g, p); m = d < 15; C, R, p, d = C[m], R[m], p[m], d[m]
        k = np.interp(shapely.line_locate_point(g, p), s, h); e = np.maximum(d - 3.1, 0); lo[R, C] = np.maximum(lo[R, C], k - e * .9); hi[R, C] = np.minimum(hi[R, C], k + e * 1.5); m = d < best[R, C]; best[R[m], C[m]] = d[m]; mid[R[m], C[m]] = k[m]
    new = np.where(lo > hi, mid, np.clip(z, lo, hi)); new = np.where(best < 3.1, mid, new); return np.where(hold & ~(room & (best < 2.8)), z, new), out


LINES_END = lambda g, p: min(Point(g.coords[0]).distance(p), Point(g.coords[-1]).distance(p)) < 32


def drawn(lines, half):
    """Distance field of roads drawn as lines, exact at the 1 m grid: 128 at the edge, 24 levels a metre."""
    m = np.zeros((N * 2, N * 2), "u1"); [cv2.polylines(m, [np.round(px(np.array(g.coords)) * 2 * 16 - 8).astype(int)], False, 1, 1, shift=4) for g in lines]; d = cv2.resize(cv2.distanceTransform(1 - m, cv2.DIST_L2, 5), (N, N), interpolation=cv2.INTER_AREA) / 2; return np.clip(128 + (half - d) * 24, 0, 255).astype("u1")

def year(y):
    global SHAPES; SHAPES = []; old = y in OLD; since = np.array([h[2] for h in T["houses"]]); n = len(FEET); stand = np.isin(np.arange(n), T["standing"][str(y)]) if old else since <= (0 if y == 1984 else 1)
    keep = [FEET[i] for i in np.nonzero(stand)[0]]; gone = [FEET[i] for i in np.nonzero(~stand)[0]]
    # -- roads: today's list for the cars, and what they need on the ground --
    R = S["roads"]; cut = lambda p, f: [q for q in p if f(q)]
    if old: roads, lines = [], [LineString(smooth(p)) for k in ("roads1931",) + (("roads1947",) if y == 1947 else ()) for p in T[k]]; paths = [LineString(smooth(p)) for p in T["paths"]]; lines, paths = farm_roads(y, lines, paths, keep)
    elif y == 1984:         # one main road from bridge to bridge, west of the later junction at Krossneset
        a, b = (np.array(R[k]["p"])[:, :2] for k in (12, 13)); g = LineString(b); b = np.array([g.interpolate(g.project(Point(q))).coords[0] for q in a]); mid = (a + b) / 2; mid = mid[(np.hypot(*(a - b).T) < 16) & (mid[:, 1] > 15652)][::-1]; tail = np.array(R[13]["p"])[:, :2]; mid = np.vstack([mid, tail[(tail[:, 0] > mid[-1, 0] + 12) & (tail[:, 1] > 16300)]])
        lines = [LineString(smooth(p, 3., p is not T["roads1984"][-1])) for p in T["roads1984"]]; q = np.vstack([np.array(R[0]["p"])[:1, :2], [(-2735, 15349), (-2716, 15392)], np.array(lines[0].coords), mid]); g = LineString(q); q = np.array([g.interpolate(s).coords[0] for s in np.arange(0, g.length, 4)]); q = np.column_stack([ni.gaussian_filter1d(q[:, k], 2.5, mode="nearest") for k in (0, 1)]); main84 = LineString(q); paths = []
        roads = [r for k, r in enumerate(R) if k not in (2, 8, 9, 10, 11, 12, 13, 14, 19, 23)] + [dict(fast=True, one=False, p=q)]
    else: roads, lines, paths = R, [], []
    # -- the ground under what came later --
    fast = [LineString(np.array(r["p"])[:, :2]) for k, r in enumerate(R) if (r["fast"] if old else k in (8, 9, 10, 11, 14, 19)) or old and k in (2, 23)] + ([LineString(np.array(R[0]["p"])[:60, :2])] if old else []) + ([LineString([q[:2] for q in R[k]["p"] if q[1] < 15640]) for k in (12, 13)] if y == 1984 else [])
    zone = raster([g.buffer(24 if old else 17) for g in fast]) & LAND if y < 1990 else np.zeros((N, N), bool)
    if y == 1984: zone &= ~raster([LineString(np.array(R[k]["p"])[:, :2]).buffer(6) for k in (2, 23)] + [g.buffer(5) for g in keep] + [box(*q["box"]) for q in HM["fine"][:3]])
    Z0 = Z.copy()
    if y == 1984:           # the bend where the old main road left today's side road for the line of today's main road
        r, c = np.nonzero(cv2.resize((zone & raster([main84.buffer(6)])).astype("f4"), (1600, 1600), interpolation=cv2.INTER_AREA) > .5); s = shapely.line_locate_point(main84, shapely.points(X0 + c * 2 + 1, Y1 - r * 2 - 1)); u = np.arange(0, main84.length, 2); v = shapely.get_coordinates(shapely.line_interpolate_point(main84, u)); hold = ~zone[(Y1 - v[:, 1]).astype(int), (v[:, 0] - X0).astype(int)]; Z0[r, c] = np.interp(s, u[hold], height(Z, v[hold, 0], v[hold, 1])); zone &= ~raster([main84.buffer(6)])
    if y < 1990:            # the rock cut away for the pump works; roads and houses of the year keep their ground
        dug = raster([shapely.Polygon(T["blasted"]["old" if old else str(y)])]) & LAND
        if not old: dug &= ~raster([LineString(np.array(r["p"])[:, :2]).buffer(5) for r in roads] + [g.buffer(4) for g in keep])
        zone |= dug
    sea = np.zeros((N, N), bool); [cv2.fillPoly(q := sea.astype("u1"), [np.round(px(r)).astype(int)], 1) is None or np.logical_or(sea, q > 0, out=sea) for r in (T["water"] if old else [])]; sea &= LAND & ~raster([shapely.Polygon(T["islet"])])
    half = lambda m: cv2.resize(m.astype("f4"), (1600, 1600), interpolation=cv2.INTER_AREA); zs, ss = half(zone | sea) > .5, half(sea) > .5; z = before(zs, ss, Z0) if zs.any() else Z0; land = LAND & ~sea
    if old:         # a shore that is a quay today sloped down to the water; at the edge of the changed ground it meets the ground beside it
        dry = half(land) > .5; z = np.where(zs & ~dry & ~ss, np.minimum(z, 1.4), z); d, (i, j) = ni.distance_transform_edt(zs | ~dry, return_indices=True); z = np.where(zs & dry, np.minimum(z, np.maximum(.6 + .8 * 2 * ni.distance_transform_edt(dry), z[i, j] - 1.2 * 2 * d)), z)
    # the lane past the barn at Østergården is cut into the hillside; js/barn.js draws the rock and the wall that hold the slope, 10.75 m from the middle of the barn
    u, v = BARN(*np.meshgrid(X0 + np.arange(1600) * 2 + 1, Y1 - np.arange(1600) * 2 - 1)); q = np.arange(-14, 17); lane = lambda t: np.interp(t, q, ni.gaussian_filter1d(height(Z, *np.array(OUT_([(-8.7, k) for k in q])).T), 1.5, mode="nearest")); behind = (u < -10.9) & (u > -30) & (np.abs(v - 1) < 11.5); z1 = z
    def pin(p): a, b = BARN(p[:, 0], p[:, 1]); return (np.abs(a + 9) < 3) & (np.abs(b - 1) < 11), lane(b)
    room = (half(raster(keep)) < .1) & (half(land) > .2) & ~behind; hold = (half(raster(keep, 1.)) > .1) | (half(land) < .5); prof = []
    if y < 1990: z, prof = level(z, lines if old else lines[1:], hold | behind, room, [] if old else [(main84, (t := np.arange(0, main84.length, 2)), height(z, *shapely.get_coordinates(shapely.line_interpolate_point(main84, t)).T))], pin)
    # the yard in front of the loft doors is level, on made ground at the southern corner, and a track leads to it
    e = np.maximum(np.maximum(-18.5 - u, u + 10.9), np.abs(v - .8) - 5.5); z = np.where((e < 8) & (u < -9), np.clip(z, FLOOR + YARD - np.maximum(e, 0) * .9, FLOOR + YARD + np.maximum(e, 0) * 1.2), z)
    z, _ = level(z, [LineString(SPUR)], hold | (u > -12.4) & (np.abs(v - 1) < 11.5) | (np.abs(v - .8) < 5.5) & (u < -10.9) & (u > -18.5), room & (u < -12.4), prof)
    if y == 1984: print("HILL", json.dumps([[round(float(a), 2) for a in (lane(k), *height(z, *np.array(OUT_([(-t, k) for t in (12, 13, 14.4, 15.4)])).T))] for k in range(-10, 13)]))
    cut_ = ((u > -13.4) & (u < -7.5)) * np.clip((11.5 - np.abs(v - 1)) / 1.5, 0, 1); z = np.where(cut_ > 0, z + np.minimum(lane(v) - z, 0) * cut_, z); zs = zs | (cut_ > 0) | (np.abs(z - z1) > .03)
    if y < 1990: k = np.concatenate([(h - height(z1, *shapely.get_coordinates(shapely.line_interpolate_point(g, t)).T)) for g, t, h in prof]); print("   roads levelled, height against the old ground at the middle", np.percentile(k, [0, 5, 50, 95, 100]).round(1))
    r, c = np.nonzero(ni.binary_dilation(zs, iterations=1)) if zs.any() else ([], []); print(y, "standing", int(stand.sum()), "ground changed", round(zs.sum() * 4 / 1e4, 1), "ha, by", np.percentile(np.abs(z - Z)[zs | (Z0 != Z)], [50, 90, 100]).round(1) if zs.any() else "", "m; new sea", int(ss.sum() * 4), "m2")
    if y < 1990:
        def tilt(h): return np.concatenate([np.abs(np.subtract(*(height(h, *(shapely.get_coordinates(shapely.line_interpolate_point(g, t[1:-1])) + k * n).T) for k in (1.6, -1.6)))) / 3.2 for g, t, _ in prof[0 if old else 1:] for q in [shapely.get_coordinates(shapely.line_interpolate_point(g, t))] for e in [q[2:] - q[:-2]] for n in [np.column_stack([-e[:, 1], e[:, 0]]) / np.hypot(*e.T)[:, None]]])
        print("   slope across the roads in percent: before", (np.percentile(tilt(z1), [50, 95, 100]) * 100).round(1), "after", (np.percentile(tilt(z), [50, 95, 100]) * 100).round(1))
    L = [q if len(q) > 7 else q for q in T["lost"].get(str(y), [])] + (T["station"] + (T["station1947"] if y == 1947 else []) if old else []); new = place(L, z, lines, keep) if L else []
    # -- walls that stop a walker --
    solid = SOLID & ~raster(gone, 1.5) | SOLID & raster(keep, .5) | raster(SHAPES) | raster([shapely.Polygon(OUT_([(-3.6, 3), (.9, 3), (.9, 6.2), (-3.6, 6.2)]))]) | raster([shapely.Polygon([(-2012.6 + a * math.cos(.843) - b * math.sin(.843), 15852.4 + a * math.sin(.843) + b * math.cos(.843)) for a, b in ((-14.6, -9), (-10.9, -9), (-10.9, 11), (-14.6, 11))])])
    # -- the ground pictures --
    car, paved, green = GA[..., 2], GA[..., 1], GA[..., 0]; ao, wood, sett = GB[..., 0], GB[..., 1], GB[..., 2]; w = cv2.resize(WOODS[..., 2 if old else 1][int((MID[3] - Y1) / 4):int((MID[3] - CORE[1]) / 4), int((X0 - MID[0]) / 4):int((CORE[2] - MID[0]) / 4)], (N, N), interpolation=cv2.INTER_LINEAR) > 110; w &= land
    bare = np.zeros((N, N), bool); near = lambda gs: cv2.distanceTransform((~raster(gs)).astype("u1"), cv2.DIST_L2, 5) if gs else np.full((N, N), 1e3, "f4"); dk, dg = near(keep + SHAPES), near(gone)
    yard_ = sdf(raster([shapely.Polygon(OUT_([(-10.6, -3.6), (-10.6, 5.2), (-18, 5.2), (-18, -3.6)]))]))
    if old:
        road = np.maximum(drawn(lines + [LineString(SPUR)], 1.6), yard_); foot = drawn(paths, .6); a_car = road; a_paved = np.zeros_like(car); a_green = np.minimum(sdf(land & ~raster([box(*b) for b in T["yard"]])), 255 - np.maximum(road, foot)); a_wood = cv2.GaussianBlur(np.where(w & (road < 100) & (dk > 5), 255, 0).astype("u1"), (0, 0), 1.2); a_sett = np.zeros_like(sett)
    else:       # a yard, a drive or a side road belongs to the building nearest to it
        main = raster([LineString(np.array(q["p"])[:, :2]).buffer(13 if q["fast"] else 7) for q in roads + ([R[12], R[13]] if y == 1984 else [])] + [MAIN.buffer(7)]); yes, no = network(keep); yes, no = raster([g.buffer(5.5) for g in yes]), raster([g.buffer(5.5) for g in no]); lost = ((dg < dk) & (dg < 70) | no) & ~yes & ~main | zone; lost = cv2.morphologyEx(lost.astype("u1"), cv2.MORPH_OPEN, E(3)) > 0; soft = np.where(lost, 0, 255).astype("u1"); a_car, a_paved, a_sett = np.minimum(car, soft), np.minimum(paved, soft), np.minimum(sett, soft)
        grown = np.where(lost & land, 255 - np.maximum(a_car, 0), 0).astype("u1"); a_green = np.maximum(green, np.where(lost & (np.maximum(car, paved) > 100) | lost & (green > 100) | lost & zone, grown, 0)); K = raster([shapely.Polygon(T[k]) for k in ("cleared1984", "moved1984")]) if y == 1984 else None
        if y == 1984: road = np.maximum.reduce([drawn([main84], 4.2), drawn(lines[1:-1], 2.4)]); road[~(K | raster([main84.buffer(9), *[g.buffer(6) for g in lines[1:]]]))] = 0; a_car, a_paved, a_sett = np.maximum(np.where(K, 0, a_car), road), np.where(K, 0, a_paved).astype("u1"), np.where(K, 0, a_sett).astype("u1"); a_green = np.where(K & land, 255 - road, np.minimum(a_green, 255 - road)).astype("u1"); lane = drawn([lines[-1], LineString(SPUR)], 1.6); a_car = np.maximum(a_car, lane); a_green = np.minimum(a_green, 255 - lane); lost |= K; bare |= raster([shapely.Polygon(T["bare1984"])])
        y_ = np.maximum(yard_, drawn([LineString(SPUR)], 1.6)); a_car = np.maximum(a_car, y_); a_green = np.minimum(a_green, 255 - y_); a_sett = np.where(raster([box(-2062, 15812, -1994, 15886)]) if y == 1996 else gravel84() & ~raster([main84.buffer(8)]), 255, 0).astype("u1")     # in 1984 and 1996 this channel marks gravel
        a_wood = np.where(lost, 0, wood).astype("u1") if y == 1996 else cv2.GaussianBlur(np.where((wood > 128) & w, 255, 0).astype("u1"), (0, 0), 1.2)
    # -- a way to every home on the island: today's road or path where there is one, otherwise the easiest way over the ground --
    H = [FEET[i] for i in OWN if stand[i]] + [g for g, q in zip(SHAPES, new) if q[0] in ("house", "farmhouse", "school", "small")]; H = [g for g in H if NEAR[drives.at([g.centroid.coords[0]])][0]]; road0 = a_car > 118; ways = drives.join_homes(z, land, road0, H, solid | raster(keep + SHAPES, .6), EASY + [(TODAY & ~zone, .3 if old else .15)] + ([(raster([g.buffer(1.5) for g in paths]), .3)] if old else []), raster([MAIN.buffer(9)]) if y == 1996 else None); print("   homes", len(H), "ways added", len(ways), round(sum(g.length for g in ways)), "m, homes still off the road", int((drives.gaps(H, drives.joined(road0 | (drives.paint(ways) > 118), ISLE)) > drives.GAP).sum()))
    if ways:
        if not old: back = raster([g.buffer(5.5) for g in ways]) & ~zone; a_car, a_paved = np.where(back, np.maximum(a_car, car), a_car), np.where(back, np.maximum(a_paved, paved), a_paved); road0 = a_car > 118; lost &= ~(back & road0); a_green = np.where(back, np.minimum(a_green, 255 - np.maximum(a_car, a_paved)), a_green).astype("u1")
        d = drives.paint(ways); a_car = np.maximum(a_car, d); a_green = np.minimum(a_green, 255 - d); a_wood = np.where(a_car > 100, 0, a_wood).astype("u1")
    if not old: a_sett = np.where((drives.paint(ways + DRIVES) > 100) & ~(road0 & TODAY) & (a_car > 100), 255, a_sett).astype("u1")
    far = (np.minimum(dk, dg) > 16) & ~zone & land; bl = lambda v: cv2.GaussianBlur(v.astype("f4"), (0, 0), 14); open_ = bl(np.where(far, ao, 0)) / np.maximum(bl(far), .02); open_ = np.where(bl(far) > .02, open_, 245); t = np.clip((14 - dg) / 6, 0, 1) * np.clip((dk - 2) / 8, 0, 1); t = np.maximum(t, cv2.GaussianBlur((zone * 1.).astype("f4"), (0, 0), 3)); a_ao = np.clip(ao * (1 - t) + open_ * t, 0, 255); a_ao = np.minimum(a_ao, 255 - 90 * np.exp(-np.minimum(near(SHAPES), 30) / 3.5)) if SHAPES else a_ao
    DST.mkdir(exist_ok=True); cv2.imwrite(str(DST / f"{y}a.webp"), np.dstack([a_green, a_paved, a_car]), [cv2.IMWRITE_WEBP_QUALITY, 88]); cv2.imwrite(str(DST / f"{y}b.webp"), np.dstack([a_ao.astype("u1"), a_wood, a_sett]), [cv2.IMWRITE_WEBP_QUALITY, 80])
    # -- colour from above: today's satellite picture, with later roads, roofs and yards painted over from the fields around them --
    b = S["pic"]; h, wd = PIC.shape[:2]; r = (b[2] - b[0]) / wd; X, Y = np.meshgrid(b[0] + (np.arange(wd) + .5) * r, b[3] - (np.arange(h) + .5) * r); at = lambda m, fill=0: cv2.remap(m.astype("f4"), (X - X0 - .5).astype("f4"), (Y1 - Y - .5).astype("f4"), cv2.INTER_LINEAR, borderValue=fill); inside = at(np.ones((N, N)))
    P = PIC.astype("f4"); on = at(cv2.erode(land.astype("u1"), E(4))) > .9; built = at(cv2.blur(((np.maximum(GA[..., 2], GA[..., 1]) > 110) | (np.minimum(dk, dg) < 3)).astype("f4"), (9, 9))); fresh = built if old else at(cv2.blur((lost & (np.maximum(car, paved) > 110) | (dg < 3) | zone | bare & (dk > 6)).astype("f4"), (9, 9)))
    good = on & (built < .02) & (at(wood) < 60) & (at(bare) < .01); bg = lambda v, s: cv2.GaussianBlur(v.astype("f4"), (0, 0), s); base = np.dstack([bg(np.where(good, P[..., k], 0), 14) / np.maximum(bg(good, 14), 1e-3) for k in range(3)]); fallback = np.median(P[good], 0); base = np.where(bg(good, 14)[..., None] > .02, base, fallback)
    grain = bg(np.random.default_rng(y).normal(0, 1, (h, wd)), 1.2); grain = grain / grain.std() * 5 + (lambda g: g / g.std() * 5)(bg(np.random.default_rng(y + 1).normal(0, 1, (h, wd)), 7)); paint = np.clip(base + grain[..., None], 0, 255)
    if old:     # heather and rough grazing away from the farms, meadow around them; dark only where the map has woods
        g = np.array([[q[1], q[2]] for q in T["symbols"][str(y)] if q[0] == "farm"]); far = np.sqrt(((X[..., None] - g[:, 0]) ** 2 + (Y[..., None] - g[:, 1]) ** 2).min(-1)); hz = cv2.remap(z.astype("f4"), ((X - X0) / 2 - .5).astype("f4"), ((Y1 - Y) / 2 - .5).astype("f4"), cv2.INTER_LINEAR); rough = np.clip((far - 130 + grain * 9) / 120, 0, 1); rough = np.clip(rough + np.clip((hz - 38) / 15, 0, 1) * .6, 0, 1)[..., None]
        field, heath = np.array([62, 122, 104.]), np.array([66, 98, 104.]); paint = field * (1 - rough) + heath * rough + grain[..., None] * [.8, 1.3, 1.3]; k = np.clip(at(w) , 0, 1)[..., None]; paint = paint * (1 - k) + np.array([42, 82, 62.]) * k; P = np.where(on[..., None], P * .12 + paint * .88, P)
    else: k = np.clip(fresh * 1.6, 0, 1)[..., None] * on[..., None]; P = P * (1 - k) + paint * k
    miss = [LineString(np.array(q["p"])[:, :2]).buffer(26) for q in S["spans"] if old or y == 1984 and q["name"] == "Nordhordlandsbrua"]
    if miss: wet = at(~LAND) > .9; m = at(raster(miss)) > .3; g = np.dstack([bg(np.where(wet & ~m, PIC[..., k], 0), 12) for k in range(3)]) / np.maximum(bg(wet & ~m, 12), 1e-3)[..., None]; P = np.where((wet & m)[..., None], g, P)
    P = np.where(inside[..., None] > .5, P, PIC); cv2.imwrite(str(DST / f"{y}m.jpg"), np.clip(P, 0, 255).astype("u1"), [cv2.IMWRITE_JPEG_QUALITY, 86])
    # -- trees: where the map has woods, and some around the houses --
    t = join(TR["t"], "<i2").reshape(6, -1) if TR["t"].shape[0] == 2 else TR["t"]; tx, ty = t[0] / 10 + TM["origin"][0], t[1] / 10 + TM["origin"][1]; rr = np.random.default_rng(5).random(len(tx)); wm = WOODS[..., 2 if old else 1] > 110; c, r = ((tx - MID[0]) / 4).astype(int), ((MID[3] - ty) / 4).astype(int); woody = wm[r.clip(0, 1874), c.clip(0, 1999)]; inn = (tx > X0) & (tx < CORE[2]) & (ty > CORE[1]) & (ty < Y1); ci, ri = (tx - X0).astype(int).clip(0, N - 1), (Y1 - ty).astype(int).clip(0, N - 1)
    close = np.where(inn, dk[ri, ci], 1e3); wall = np.where(inn, solid[ri, ci], False); way = np.where(inn, a_car[ri, ci] > 118, False); trees = (woody | (close < 45) & (rr < (.22 if old else .7)) | (rr < (.012 if old else .25))) & ~way & ~wall & (close > 2.5) if y < 1996 else ~way
    if y == 1984: trees &= ~(inn & raster([lines[-1].buffer(2.5)])[ri, ci])
    a, b = BARN(tx, ty); trees &= ~((a > -20) & (a < -9) & (np.abs(b - .8) < 6.5))
    trees &= np.hypot(tx + 2016.6, ty - 15847.9) > 14    # none in the barn at Østergården or on its bridge
    sown = np.zeros((6, 0), "<i2")
    if y < 1996:    # woods on the map where hardly a tree stands today: trees like those in the other woods, about 7 m apart
        g = np.random.default_rng(11); gx, gy = np.meshgrid(np.arange(X0 + 3, CORE[2], 7), np.arange(CORE[1] + 3, Y1, 7)); gx, gy = (v.ravel() + g.uniform(-2.8, 2.8, v.size) for v in (gx, gy)); i, j = (Y1 - gy).astype(int).clip(0, N - 1), (gx - X0).astype(int).clip(0, N - 1); d, _ = cKDTree(np.column_stack([tx, ty])[trees]).query(np.column_stack([gx, gy]))
        q = (a_wood[i, j] > 150) & land[i, j] & (dk[i, j] > 6) & ~solid[i, j] & (a_car[i, j] < 90) & (d > 6.5) & (np.hypot(gx + 2016.6, gy - 15847.9) > 14); gx, gy = gx[q], gy[q]; like = g.choice(np.nonzero(trees & woody & (t[3] > 40) & (t[3] < 160))[0], len(gx)); sown = np.vstack([(gx - TM["origin"][0]) * 10, (gy - TM["origin"][1]) * 10, height(z, gx, gy) * 20, t[3:, like]]).round().astype("<i2")
    # -- things on the ground and on the water --
    ok = lambda q, d: 0 <= (i := int(Y1 - q[1])) < N and 0 <= (j := int(q[0] - X0)) < N and dk[i, j] < d; rnd = np.random.default_rng(9).random(1000)
    if y == 1984: h = height(z, *np.array(roads[-1]["p"]).T); roads[-1]["p"] = [[round(float(a), 2), round(float(b), 2), round(float(c), 2)] for (a, b), c in zip(roads[-1]["p"], ni.gaussian_filter1d(h, 2))]
    sc = dict(roads=[{**q, "fast": False} if old else q for q in roads], traffic={1931: 0, 1947: 0, 1984: 60, 1996: 120}[y])
    if old: sc |= dict(walk=[], parked=[], bridges=[], spans=[], wooden=True, boats=T["boats"], piers=T["piers1931"] + (T["piers1947"] if y == 1947 else []) + quays(y, stand))
    elif y == 1984: sc |= dict(walk=[], parked=[q for i, q in enumerate(S["parked"]) if ok(q, 35) and rnd[i] < .6], bridges=[q for k, q in enumerate(S["bridges"]) if k != 8], spans=[q for q in S["spans"] if q["name"] != "Nordhordlandsbrua"], boats=[q for i, q in enumerate(S["boats"]) if rnd[i] < .5 and q[2] < 12 and q[1] > 13960 and q[0] > CORE[0]], piers=quays(y, stand))
    else: sc |= dict(parked=[q for i, q in enumerate(S["parked"]) if ok(q, 45) and rnd[i] < .8], boats=[q for i, q in enumerate(S["boats"]) if rnd[i] < .7 and q[0] > CORE[0]], piers=quays(y, stand))
    arr = dict(stand=np.packbits(stand), solid=np.packbits(solid), tree=np.packbits(trees)) | ({"sown": export.split(sown.ravel())} if sown.size else {}); meta = dict(year=y, scene=sc, name=y)
    if zs.any():
        far = ni.distance_transform_edt(~(zs | ss | (Z0 != Z))); q = np.where(far <= 1.5, np.round(z * 50), -32768).astype("i2"); r, c = np.nonzero(q > -32768); r0, r1, c0, c1 = r.min(), r.max() + 1, c.min(), c.max() + 1; arr["z"] = export.split(np.diff(q[r0:r1, c0:c1].astype("i4"), axis=1, prepend=0).astype("<i2")); arr["land"] = np.packbits(land); meta["relief"] = dict(box=[float(X0 + c0 * 2), float(Y1 - r1 * 2), float(X0 + c1 * 2), float(Y1 - r0 * 2)], w=int(c1 - c0), h=int(r1 - r0), res=2, s=50); meta["fine"] = [k for k, f in enumerate(HM["fine"]) if not old and k not in ((3,) if y == 1984 else ())]
    if new: ex, meta["extra"] = extras(new); arr |= ex
    export.OUT = DST; export.pack(str(y), arr, meta); print("   put back", len(new), "trees", int(trees.sum()), "of", len(trees), "and", sown.shape[1], "sown", {k: round((DST / f"{y}{k}").stat().st_size / 1e3) for k in ("a.webp", "b.webp", "m.jpg", ".bin.gz")}); return dict(year=y, stand=int(stand.sum()), added=len(new), trees=int(trees.sum()), sown=int(sown.shape[1]))

if __name__ == "__main__":
    F = pickle.load(open(ROOT / "work" / "region" / "features.pkl", "rb")); C = box(*CORE); MAIN = shapely.union_all([LineString(np.asarray(c)[:, :2]) for t, c, *_ in F["road"] if t.get("highway") in ("trunk", "primary", "secondary", "trunk_link") and len(c) > 1]).intersection(C); LINES = [g for t, c, *_ in F["road"] if t.get("highway") not in ("motorway", "trunk", "motorway_link", "trunk_link", "steps") and len(c) > 1 and C.intersects(g := LineString(np.asarray(c)[:, :2]))]; NOW = shapely.STRtree(LINES); FEET = footprints()
    W = json.loads(drives.FILE.read_text()); OWN = W["homes"]; DRIVES = [LineString(q) for q in W["ways"]]; ISLE = drives.island(LAND); NEAR = cv2.dilate(ISLE.astype("u1"), E(6)) > 0; EASY = drives.easy()
    DRIVEN = [LineString(np.asarray(c)[:, :2]) for t, c, *_ in F["road"] if t.get("highway") not in ("motorway", "trunk", "motorway_link", "trunk_link", "steps", "path", "footway", "cycleway", "pedestrian", "bridleway", "platform") and len(c) > 1 and C.intersects(LineString(np.asarray(c)[:, :2]))]; TODAY = raster([g.buffer(2) for g in DRIVEN]); k = shapely.STRtree(V := shapely.points(np.vstack([np.asarray(g.coords) for g in DRIVEN + DRIVES])))
    for g in list(DRIVES):      # a drive ends on the edge of a road; lead both its ends on to the nearest corner of another line, so that the shortest way can go through
        for e in (g.coords[0], g.coords[-1]):
            q = [V[i] for i in k.query(Point(e), predicate="dwithin", distance=25) if g.distance(V[i]) > .05]
            if q: DRIVEN.append(LineString([e, min(q, key=Point(e).distance).coords[0]]))
    DRIVEN += DRIVES
    P = np.array([g.centroid.coords[0] for g in FEET]); off = np.hypot(*(P - np.array([h[:2] for h in T["houses"]])).T).max(); assert off < 3, f"the buildings are numbered differently now: {off:.0f} m"
    out = [year(y) for y in ([int(v) for v in sys.argv[1:]] or (1931, 1947, 1984, 1996))]
    (DST / "cells.json").write_text(json.dumps(T["cells"], separators=(",", ":")))
