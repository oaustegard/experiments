"""Road underpasses and one wide bridge at Flatøy, measured one by one. Needs AREA=flatoy and the finished data of export.py and buses.py.

ground.py leaves out ways that the map calls tunnels, and the terrain model shows only the upper road, so without this the two roads meet as a crossing.
For each way in UNDER this reads the 25 cm surface model, which shows both mouths, and then patches the packed files in place:
  terrain.bin.gz   a trench at the height of the lower road, in a piece of ground meshed anew
  height.bin.gz    the same ground on a half-metre grid ("fine"), and the side walls as obstacles
  groundA/B.webp   the lower road through the opening, darker under the deck
  scene.json       the upper road as a bridge deck with side walls ("walls"), and the traffic at its height
  trips.bin.gz     the bus trips at the height of the deck
Where the E39 crosses the 564 the map has a bridge for every lane. The survey shows one deck, 22 m wide, and MERGED puts that in their place.
A second run finds its own decks in scene.json and stops. Measurements go to results/underpasses.json."""
import gzip, json, os, urllib.request
os.environ.setdefault("AREA", "flatoy")
import cv2, numpy as np, shapely, triangle
from pyproj import Transformer
from scipy import ndimage as ni
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, box
import export, fetch, ground
from common import *

# the way under the road: where its opening ends to the right and to the left of the mapped line, metres, read off the surface model
UNDER = {466694883: (-3.3, 5.1), 29073223: (-2.4, 2.3), 81084998: (-3.3, 3.0)}
MERGED = dict(name="E39 over the 564", at=(-2590, 15515), seed=((-2600.5, 15501), (-2587, 15530.5)), kind="trunk")     # the middle of the deck at its two ends
REACH, THICK = 60, 1.      # half the survey window; thickness of the deck in props.js
W2M, M2W = (Transformer.from_crs(4326, EPSG, always_xy=True), Transformer.from_crs(EPSG, 4326, always_xy=True))

def read(path):
    raw = gzip.decompress(path.read_bytes()); n = int.from_bytes(raw[:4], "little"); h = json.loads(raw[4:4 + n])
    return {k: np.frombuffer(raw, t, int(np.prod(s)), 4 + n + o).reshape(s).copy() for k, (t, s, o) in h["arrays"].items()}, h["meta"]
def whole(a, t): return np.ascontiguousarray(a.reshape(a.shape[0], -1).T).view(t).ravel()     # undoes export.split
def way(i):
    d = json.loads(fetch.get(f"https://api.openstreetmap.org/api/0.6/way/{i}/full.json", RAW / f"way_{i}.json").read_text()); N = {e["id"]: (e["lon"], e["lat"]) for e in d["elements"] if e["type"] == "node"}; w = next(e for e in d["elements"] if e["type"] == "way")
    return w["tags"], np.array([W2M.transform(*N[n]) for n in w["nodes"]]) - ORIGIN
def survey(name, c):
    out = []
    for k, svc, r in (("dtm", "Prosjekt_DTM", .5), ("dom", "Prosjekt_DOM", .25)):
        f = RAW / f"under_{name}_{k}.npy"
        if not f.exists(): np.save(f, fetch.tile(svc, *(np.array(c) - REACH), 2 * REACH, 2 * REACH, r))
        out.append((np.load(f), r))
    return out
def sample(g, c, q): a, r = g; q = np.atleast_2d(q); return ni.map_coordinates(a, [(c[1] + REACH - q[:, 1]) / r - .5, (q[:, 0] - c[0] + REACH) / r - .5], order=1, mode="nearest")
def surface(t, r, z):
    """A gentle curve along the road and one slope across it, with cars and railings thrown out."""
    X = np.column_stack([np.ones(len(t)), t, t * t, r]); k = np.isfinite(z) & (np.abs(z - np.median(z)) < 1.5)
    for _ in range(6): f = np.linalg.lstsq(X[k], z[k], rcond=None)[0]; e = z - X @ f; k = np.abs(e) < .15
    return f, float(np.std(e[k])), k.mean()
def upper(name, c):
    """The carriageways on the ground around an underpass: where the terrain model cuts into them, the surface model has the road."""
    a, b = (M2W.transform(*(np.array(c) + s * REACH + ORIGIN)) for s in (-1, 1)); d = json.loads(fetch.get("https://api.openstreetmap.org/api/0.6/map.json?bbox=%.6f,%.6f,%.6f,%.6f" % (*a, *b), RAW / f"under_{name}_map.json").read_text()); N = {e["id"]: (e["lon"], e["lat"]) for e in d["elements"] if e["type"] == "node"}
    W = [(e["tags"], np.array([W2M.transform(*N[n]) for n in e["nodes"] if n in N]) - ORIGIN) for e in d["elements"] if e["type"] == "way" and e.get("tags", {}).get("highway") in ("trunk", "primary", "trunk_link", "secondary")]
    return shapely.union_all([LineString(w).buffer(ground.WID[t["highway"]] / 2 + 1, cap_style="flat") for t, w in W if len(w) > 1 and not t.get("bridge") and not t.get("tunnel")])
def inside(tri, q):
    """Height of the points q on the triangles tri (n, 3, 3); nan outside."""
    z = np.full(len(q), np.nan); a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]; d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1]); k = np.abs(d) > 1e-9; a, b, c, d = a[k], b[k], c[k], d[k]
    for i in range(0, len(q), 2000):
        x, y = q[i:i + 2000, 0, None], q[i:i + 2000, 1, None]; u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / d; v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / d
        m = np.minimum(np.minimum(u, v), 1 - u - v); j = m.argmax(1); r = np.arange(len(j)); ok = m[r, j] > -1e-4; z[i:i + 2000] = np.where(ok, u[r, j] * a[j, 2] + v[r, j] * b[j, 2] + (1 - u - v)[r, j] * c[j, 2], np.nan)
    return z

class Deck:
    """A measured road surface on a bridge: middle P.m, along P.u from P.t0 to P.t1, across P.r, width P.w, height by P.f; and the ground around it."""
    def at(P, g, q): return sample(g, P.c, q)
    def deck(P, q): v = np.atleast_2d(q) - P.m; t, r = v @ P.u, v @ P.r; return P.f[0] + P.f[1] * t + P.f[2] * t * t + P.f[3] * r
    def rect(P, g): h = P.w / 2 + g; return Polygon([P.m + t * P.u + r * P.r for t, r in ((P.t0 - g, -h), (P.t1 + g, -h), (P.t1 + g, h), (P.t0 - g, h))])
    def bare(P, q): z = P.at(P.dtm, q); f = P.at(P.flat, q); return np.where(shapely.intersects_xy(P.upper, *q.T) & (f > z + .2) & (f < z + 8), f, z)
    def look(P, name): P.dtm, P.dom = survey(name, P.c); P.upper = upper(name, P.c).intersection(box(*(P.c - 45), *(P.c + 45))); P.flat = (ni.percentile_filter(P.dom[0], 40, 7), P.dom[1])
    def top(P, q): return np.where(shapely.intersects_xy(P.strip, *q.T), P.deck(q), P.surface(q))
    def entry(P, kind, n=3, **more): k = max(2, int(np.ceil((P.t1 - P.t0) / n)) + 1); q = P.m + np.linspace(P.t0, P.t1, k)[:, None] * P.u; return dict(w=round(P.w, 2), k=kind, c=round(float(P.f[3] * (P.r @ [-P.u[1], P.u[0]])), 4), p=np.column_stack([q, P.deck(q)]).round(2).tolist(), g=np.minimum(P.deck(q) - 1, P.at(P.dtm, q)).round(1).tolist(), **more)
class Pass(Deck):
    """One underpass in its own frame: s along the lower road from the first point of the way, o to the left of it."""
    def __init__(P, i, side):
        P.id, (P.lo, P.hi) = i, side; P.tags, P.line = way(i); P.a = P.line[0]; v = P.line[-1] - P.a; P.L = float(np.hypot(*v)); P.d = v / P.L; P.n = np.array([-P.d[1], P.d[0]]); P.c = np.round(P.a + v / 2)
        P.look(i)
        # the two edges of the deck: out from the middle until the surface drops by more than 2.5 m
        O = np.arange(P.lo + .4, P.hi - .3, .25); S = np.arange(0, P.L / 2 + 14, .1); E = []
        for sg in (-1, 1):
            e = []
            for o in O:
                z = P.at(P.dom, P.xy(P.L / 2 + sg * S, o)); low = ni.minimum_filter1d((z < np.median(z[:20]) - 2.5).astype(int), 5); e.append(S[low.argmax()] - .2)
            m = np.median([(e[b] - e[a]) / (O[b] - O[a]) for a in range(len(O)) for b in range(a + 4, len(O))]); q = np.median(np.array(e) - m * O); E.append((sg * m, P.L / 2 + sg * q)); print(f"  edge: s = {P.L / 2 + sg * q:.2f} {sg * m:+.2f} o, off by at most {np.abs(np.array(e) - m * O - q).max():.2f}")
        P.E = E; m = (E[0][0] + E[1][0]) / 2; P.u = P.d * m + P.n; P.u /= np.hypot(*P.u); P.r = np.array([P.u[1], -P.u[0]]); P.r *= np.sign(P.r @ P.d); mid = (P.lo + P.hi) / 2; A, B = (P.xy(k * mid + q, mid) for k, q in E); P.m = (A + B) / 2; P.w = float((B - A) @ P.r)
        C = [P.xy(k * o + q, o) for k, q in E for o in (P.lo, P.hi)]; t = [(c - P.m) @ P.u for c in C]; P.t0, P.t1 = min(t) - 3.5, max(t) + 3.5
        # the road surface on top
        t, r = np.meshgrid(np.arange(P.t0 - 4, P.t1 + 4, .25), np.arange(-P.w / 2 + .9, P.w / 2 - .8, .25)); t, r = t.ravel(), r.ravel(); z = P.at(P.dom, P.m + t[:, None] * P.u + r[:, None] * P.r); P.f, P.fit, k = surface(t, r, z); print(f"  deck {P.w:.1f} m wide, {P.t1 - P.t0:.1f} m long, at {P.f[0]:.2f} m, slopes {P.f[1]:.3f} along {P.f[3]:.3f} across, {k * 100:.0f}% of the survey within {P.fit:.3f} m")
        # the road below: read at both mouths, straight in between
        q = np.linspace(P.lo + 1, P.hi - 1, 9); s, z = [], []
        for (m, b), sg in zip(E, (-1, 1)):
            for e in (4, 3, 2, 1.25): s.append(m * mid + b + sg * e); z.append(float(np.median(P.at(P.dom, P.xy(m * q + b + sg * e, q)))))
        k = np.argsort(s); P.fs, P.fz = np.array(s)[k], np.array(z)[k]; print("  floor", P.fz.round(2).tolist(), "clearance %.2f to %.2f m" % tuple(sorted((P.deck(A)[0] - THICK - P.fz[3], P.deck(B)[0] - THICK - P.fz[4]))))
        P.strip = P.rect(0); P.hole = P.corridor(0, 0); 
        x, y = np.meshgrid(np.arange(-45, 45.1), np.arange(-45, 45.1)); q = P.c + np.column_stack([x.ravel(), y.ravel()]); k = shapely.contains_xy(P.upper, *q.T) & ~shapely.contains_xy(P.strip, *q.T); k[k] = P.at(P.flat, q[k]) - P.at(P.dtm, q[k]) > .35; lab, n = ni.label(k.reshape(x.shape)); big = np.isin(lab, 1 + np.nonzero(np.bincount(lab.ravel())[1:] > 12)[0]).ravel(); P.cut = shapely.union_all(shapely.points(q[big]).tolist()).buffer(1) if big.any() else Polygon(); print(f"  {big.sum()} m2 of the upper road missing from the terrain model")
        P.near = P.strip.union(P.corridor(0, 3)).union(P.cut); P.zone = P.strip.union(P.corridor(0, 4)).buffer(9).union(P.cut.buffer(6)).buffer(4).buffer(-4)
    def xy(P, s, o): return P.a + np.multiply.outer(np.asarray(s, float) + 0 * np.asarray(o), P.d) + np.multiply.outer(np.asarray(o, float) + 0 * np.asarray(s), P.n)
    def so(P, q): v = np.atleast_2d(q) - P.a; return v @ P.d, v @ P.n
    def corridor(P, side, out): (m0, b0), (m1, b1) = P.E; l, h = P.lo - side, P.hi + side; return Polygon([P.xy(m0 * l + b0 - out, l), P.xy(m1 * l + b1 + out, l), P.xy(m1 * h + b1 + out, h), P.xy(m0 * h + b0 - out, h)])
    def height(P, q):
        z = np.where(shapely.intersects_xy(P.rect(-.24), *q.T), P.deck(q) - .35, P.bare(q))
        return np.where(shapely.intersects_xy(P.corridor(.26, 3.01), *q.T), np.interp(P.so(q)[0], P.fs, P.fz), z)
    def lines(P): return [P.corridor(.25, 3), P.rect(-.25), P.rect(.15)], [P.corridor(.6, 3)]
class Wide(Deck):
    """The one deck that the survey shows where the map has a bridge for every lane."""
    hole = None
    def __init__(P):
        P.id = MERGED["name"]; print(P.id); P.c = np.array(MERGED["at"], float); P.look("merged"); a, b = map(np.array, MERGED["seed"]); L = float(np.hypot(*(b - a))); u = (b - a) / L; at = lambda q: P.at(P.dom, q)
        line = lambda t, e: (lambda m: (m, float(np.median(e - m * t))))(float(np.median([(e[j] - e[i]) / (t[j] - t[i]) for i in range(len(t)) for j in range(i + 8, len(t))])))
        for _ in range(4):      # beyond the railings at both edges the surface drops: turn and shift the middle line until it lies between them, whatever the trees at the corners do
            n = np.array([-u[1], u[0]]); t = np.arange(4, L - 4, .25); O = np.arange(6, 16, .1); e = np.array([[O[(at(a + v * u + s * O[:, None] * n) < at((a + v * u)[None])[0] - 2.5).argmax()] for s in (1, -1)] for v in t]); (m0, q0), (m1, q1) = (line(t, e[:, k]) for k in (0, 1)); a = a + (q0 - q1) / 2 * n; u = u + (m0 - m1) / 2 * n; u /= np.hypot(*u)
        P.w = float(np.median(e.sum(1))); P.u, P.r, P.m = u, np.array([-u[1], u[0]]), a + L / 2 * u; P.t0, P.t1 = -L / 2 - 3, L / 2 + 3; t, r = np.meshgrid(np.arange(P.t0, P.t1, .25), np.arange(-P.w / 2 + 1.2, P.w / 2 - 1.2, .25)); t, r = t.ravel(), r.ravel(); P.f, P.fit, k = surface(t, r, at(P.m + t[:, None] * P.u + r[:, None] * P.r))
        P.strip = P.rect(0); P.cut = Polygon(); P.near = P.strip; P.zone = P.strip.buffer(8); print(f"  deck {P.w:.1f} m wide, {P.t1 - P.t0:.1f} m long, at {P.f[0]:.2f} m, slopes {P.f[1]:.3f} along {P.f[3]:.3f} across, {k * 100:.0f}% of the survey within {P.fit:.3f} m, edges {m0 - m1:.3f} from parallel to the middle")
    def height(P, q): z = P.bare(q); return np.where(shapely.intersects_xy(P.rect(-.24), *q.T), np.minimum(z, P.deck(q) - .35), z)
    def lines(P): return [P.rect(-.25), P.rect(.15)], []

def mesh(P, V, N, F, tile):
    """Cut the triangles around the underpass out of the mesh and fill the hole with new ones. F indexes welded vertices."""
    cut = shapely.intersects(shapely.polygons(V[F][:, :, :2]), P.zone); old = F[cut]; e = np.sort(np.vstack([old[:, [0, 1]], old[:, [1, 2]], old[:, [2, 0]]]), axis=1); u, c = np.unique(e, axis=0, return_counts=True); rim = u[c == 1]; ids = np.unique(rim); R = shapely.union_all(shapely.polygons(V[old][:, :, :2])); R = R if R.geom_type == "Polygon" else max(R.geoms, key=lambda g: g.area); assert not R.interiors and len(ids) == len(rim), "the hole is not one simple ring"
    ring = R.exterior; keep = R.buffer(-1)
    lines = shapely.union_all([g.exterior.segmentize(1.5).intersection(keep) for g in P.lines()[0]] + [g.exterior.segmentize(1.5).intersection(P.rect(-.25)) for g in P.lines()[1]]); lines = [np.array(g.coords) for g in getattr(shapely.line_merge(lines), "geoms", [lines])]
    x0, y0, x1, y1 = R.bounds; near = P.near; L = shapely.MultiLineString(lines); G = []
    for step, test in ((1., lambda q: shapely.distance(near, q) < 4), (2.5, lambda q: shapely.distance(near, q) >= 4)):
        x, y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step)); x[1::2] += step / 2; q = np.column_stack([x.ravel(), y.ravel()]); p = shapely.points(q); G.append(q[shapely.contains(R, p) & (shapely.distance(ring, p) > step * .7) & (shapely.distance(L, p) > .45) & test(p)])
    pts = [V[ids][:, :2], *G]; seg = [np.searchsorted(ids, rim)]; n = sum(map(len, pts))
    for l in lines: pts.append(l); seg.append(np.column_stack([np.arange(len(l) - 1), np.arange(1, len(l))]) + n); n += len(l)
    pts = np.vstack(pts); key, first, inv = np.unique(np.round(pts, 3), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); seg = np.unique(np.sort(inv[np.vstack(seg)], axis=1), axis=0); seg = seg[seg[:, 0] != seg[:, 1]]
    T = triangle.triangulate(dict(vertices=pts[first], segments=seg), "p"); q, f = T["vertices"], T["triangles"]; f = f[shapely.contains_xy(R, *q[f].mean(1).T)]; d, j = cKDTree(V[ids][:, :2]).query(q); rimmed = d < 1e-3
    w = np.clip(shapely.distance(ring, shapely.points(q)) / 3, 0, 1); was = inside(V[old], q); z = P.height(q); z = np.where(np.isfinite(was), was * (1 - w) + z * w, z); z[rimmed] = V[ids[j[rimmed]], 2]; q = np.column_stack([q, z])
    a = q[f]; nr = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); flip = nr[:, 2] < 0; f[flip] = f[flip][:, ::-1]; nr[flip] *= -1; m = np.zeros((len(q), 3)); [np.add.at(m, f[:, k], nr) for k in range(3)]; m /= np.linalg.norm(m, axis=1)[:, None]; nn = m[:, :2]; nn[rimmed] = N[ids[j[rimmed]]]
    ix = np.where(rimmed, ids[j], len(V) + np.cumsum(~rimmed) - 1); V, N = np.vstack([V, q[~rimmed]]), np.vstack([N, nn[~rimmed]]); g = ix[f]; cen = V[g].mean(1); c = np.floor((cen[:, :2] + 40000) / 400).astype(int)
    print(f"  ground: {cut.sum()} triangles out, {len(g)} in"); return V, N, np.vstack([F[~cut], g]), np.concatenate([tile[~cut], c[:, 0] * 1000 + c[:, 1]]), R

def main():
    S = json.loads((OUT / "scene.json").read_text())
    if any(g.get("under") for g in S["bridges"]): raise SystemExit("the underpasses are in scene.json already")
    PS = []
    for i, side in UNDER.items(): print(i); PS.append(Pass(i, side))
    PS.append(Wide())
    # --- the mesh. Only the tiles that change are packed again.
    A, M = read(OUT / "terrain.bin.gz"); p = whole(A["p"], "<i2").reshape(3, -1).T.astype(int); nr = A["n"].T; I = whole(A["i"], "<i4"); T = M["tiles"]
    V, N, F, tile = [], [], [], []; base = 0; tid = []
    for l, ox, oy, oz, s, v0, vc, i0, ic, *_ in T:
        f = np.cumsum(I[i0:i0 + ic]).reshape(-1, 3); v = p[v0:v0 + vc] * s + [ox, oy, oz]; c = np.floor((v[f].mean(1)[:, :2].mean(0) + 40000) / 400).astype(int) if l == 0 else None; tid.append(int(c[0] * 1000 + c[1]) if l == 0 else None)
        if l == 0 and any(shapely.box(*v[:, :2].min(0), *v[:, :2].max(0)).intersects(P.zone.buffer(30)) for P in PS): V.append(v); N.append(nr[v0:v0 + vc] / 127); F.append(f + base); tile += [tid[-1]] * len(f); base += vc
    V, N, F, tile = np.vstack(V), np.vstack(N), np.vstack(F), np.array(tile); touched = set(tile.tolist())
    # neighbouring tiles repeat the points along their edge, rounded a little differently
    pair = cKDTree(V[:, :2]).query_pairs(.03, output_type="ndarray"); pair = pair[np.abs(V[pair[:, 0], 2] - V[pair[:, 1], 2]) < .05]; root = np.arange(len(V)); [root.__setitem__(b, root[a]) for a, b in pair[np.lexsort(pair.T)]]; F = root[F]; rings = []
    for P in PS: V, N, F, tile, R = mesh(P, V, N, F, tile); rings.append(R)
    pp, nn, ii, tt = [], [], [], []; nv = ni_ = 0
    for k, (l, ox, oy, oz, s, v0, vc, i0, ic, z0, z1) in zip(tid, T):
        if k not in touched: a, b, c = p[v0:v0 + vc], nr[v0:v0 + vc], I[i0:i0 + ic]; o = [ox, oy, oz]
        else:
            u, g = export.reorder(V, F[tile == k]); v = V[u]; lo, hi = v.min(0), v.max(0); o = np.round((lo + hi) / 2, 2); s = max(.005, float((hi - lo).max()) / 2 / 32000); a, b, c = np.round((v - o) / s), np.round(N[u] * 127), export.delta(g); o = o.tolist(); z0, z1 = float(lo[2]), float(hi[2])
        pp.append(a.astype("i2")); nn.append(b.astype("i1")); ii.append(c.astype("i4")); tt.append([l, *o, s, nv, len(a), ni_, len(c), z0, z1]); nv += len(a); ni_ += len(c)
    assert touched <= set(tid); pp = np.vstack(pp); export.pack("terrain", dict(p=export.split(pp.T.copy().reshape(3, -1)), n=np.vstack(nn).T.copy(), i=export.split(np.concatenate(ii)), coast=A["coast"]), dict(tiles=tt))
    # --- the walking grid
    A, M = read(OUT / "height.bin.gz"); H = np.cumsum(whole(A["core"], "<i2").reshape(1600, 1600).astype(int), axis=1) / 50; solid = np.unpackbits(A["solid"]).reshape(3200, 3200); M["fine"] = []; tri = V[F]
    for n, (P, R) in enumerate(zip(PS, rings)):
        x0, y0, x1, y1 = np.r_[np.floor(R.bounds[:2]), np.ceil(R.bounds[2:])].astype(int).tolist(); x, y = np.meshgrid(np.arange(x0 + .25, x1, .5), np.arange(y1 - .25, y0, -.5)); q = np.column_stack([x.ravel(), y.ravel()]); b = tri[(tri[:, :, 0].max(1) > x0) & (tri[:, :, 0].min(1) < x1) & (tri[:, :, 1].max(1) > y0) & (tri[:, :, 1].min(1) < y1)]
        old = ni.map_coordinates(H, [(CORE[3] - q[:, 1]) / 2 - .5, (q[:, 0] - CORE[0]) / 2 - .5], order=1, mode="nearest"); g = shapely.points(q); w = np.where(shapely.contains(R, g), np.clip(shapely.distance(R.exterior, g) / 3, 0, 1), 0); new = inside(b, q); z = np.where(w > 0, old * (1 - w) + np.nan_to_num(new) * w, old); assert np.isfinite(new[w > 0]).all()
        z = z.reshape(x.shape); A[f"f{n}"] = export.split(np.diff(np.round(z * 50).astype("i2"), axis=1, prepend=0).astype("i2")); M["fine"].append(dict(box=[x0, y0, x1, y1], res=.5, w=x.shape[1], h=x.shape[0], s=50)); P.surface = lambda q, z=z, x0=x0, y1=y1: ni.map_coordinates(z, [(y1 - q[:, 1]) / .5 - .5, (q[:, 0] - x0) / .5 - .5], order=1, mode="nearest")
        if not P.hole: continue
        c, r = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); q = np.column_stack([c.ravel(), r.ravel()]) + .5; wall = shapely.union_all([LineString(np.array(P.hole.exterior.coords)[[0, 1]]), LineString(np.array(P.hole.exterior.coords)[[2, 3]])]); k = shapely.distance(wall, shapely.points(q)) < .6; k &= ~shapely.contains_xy(P.hole.buffer(-.45), *q.T); q = q[k]; solid[(CORE[3] - q[:, 1]).astype(int), (q[:, 0] - CORE[0]).astype(int)] = 1
    A["solid"] = np.packbits(solid); export.pack("height", A, M)
    # --- the pictures of the ground
    im = {n: cv2.imread(str(OUT / f"{n}.webp")) for n in ("groundA", "groundB")}; was = {k: v.copy() for k, v in im.items()}; K = 4
    for P in PS[:-1]:
        x0, y0, x1, y1 = np.r_[np.floor(P.strip.bounds[:2]) - 14, np.ceil(P.strip.bounds[2:]) + 14].astype(int); win = np.s_[CORE[3] - y1:CORE[3] - y0, x0 - CORE[0]:x1 - CORE[0]]; x, y = np.meshgrid(x0 + (np.arange((x1 - x0) * K) + .5) / K, y1 - (np.arange((y1 - y0) * K) + .5) / K); hole = shapely.contains_xy(P.hole, x, y); wide = ground.WID[P.tags["highway"]]
        v = P.line; v = np.vstack([v[0] - (v[1] - v[0]) * 2, v, v[-1] + (v[-1] - v[-2]) * 2]); road = shapely.contains_xy(LineString(v).buffer(wide / 2), x, y); mouth = shapely.contains_xy(LineString(P.line).buffer(wide / 2), x, y) & ~shapely.contains_xy(P.strip, x, y); X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y1, y0, -1) - .5); near = shapely.distance(P.hole.union(LineString(P.line)), shapely.points(X, Y)); under = shapely.distance(P.hole, shapely.points(X, Y)) < .5
        h = P.surface(np.column_stack([x.ravel(), y.ravel()])).reshape(x.shape); bank = (np.hypot(*np.gradient(ni.gaussian_filter(h, 1), 1 / K)) > .8) & (shapely.distance(P.corridor(0, 3), shapely.points(x, y)) < 7) & ~shapely.contains_xy(P.strip.union(P.corridor(-.3, 3)), x, y); near = np.minimum(near, cv2.resize(ni.distance_transform_edt(~bank).astype("f4") / K, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA) + 3); blend = np.clip((6 - near) / 1.5, 0, 1)       # no asphalt down the sides of the trench
        def edge(ch, inner, road=False):       # the tunnel on the map may begin outside the deck: there the road was left out too
            a = ch[win].astype("f4"); m = cv2.resize(a, None, fx=K, fy=K, interpolation=cv2.INTER_LINEAR) > 128; m = np.where(hole, inner, np.where(mouth, road, m & ~(bank & road))).astype("u1"); d = (cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)) / K; d = np.clip(128 + cv2.resize(np.clip(d, -5.3, 5.3), (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA) * ground.SD, 0, 255); ch[win] = np.round(a * (1 - blend) + d * blend)
        a, b = im["groundA"], im["groundB"]; edge(a[..., 2], road, True); edge(a[..., 1], ~road); edge(a[..., 0], False); edge(b[..., 2], False); edge(b[..., 1], False)
        s, _ = P.so(np.column_stack([X.ravel(), Y.ravel()])); mid = (P.lo + P.hi) / 2; e = [m * mid + q for m, q in P.E]; deep = np.minimum(s - e[0], e[1] - s).reshape(X.shape); dark = np.clip(.62 - deep * .09, .16, 1); b[win][..., 0] = np.where(under, np.minimum(b[win][..., 0], dark * 255), b[win][..., 0])
    for n in im: cv2.imwrite(str(OUT / f"{n}.webp"), im[n], [cv2.IMWRITE_WEBP_QUALITY, 90]); q = cv2.imread(str(OUT / f"{n}.webp")).astype(int); print(n, "%.0f kB" % ((OUT / f"{n}.webp").stat().st_size / 1e3), "mean change", np.abs(q - was[n]).mean().round(2))
    # --- decks and traffic
    res = {}; A, M = read(OUT / "trees.bin.gz"); tr = whole(A["t"], "<i2").reshape(6, -1).astype(float); tx = np.column_stack([tr[0] / 10 + M["origin"][0], tr[1] / 10 + M["origin"][1]]); gone = np.zeros(len(tx), bool)
    for P, R in zip(PS, rings):
        if P.hole:
            C = np.array(P.hole.exterior.coords); walls = [[[round(float(v), 2) for v in (*C[m], np.interp(P.so(C[m])[0][0], P.fs, P.fz), P.deck(C[m])[0] - THICK)] for m in j] for j in ((0, 1), (2, 3))]; S["bridges"].append(P.entry("primary" if P.id == 29073223 else "trunk", under=P.id, walls=walls))
        else: n = len(S["bridges"]); S["bridges"] = [g for g in S["bridges"] if not P.strip.buffer(1).contains(LineString([c[:2] for c in g["p"]]).centroid)]; print(P.id, n - len(S["bridges"]), "decks become one"); S["bridges"].append(P.entry(MERGED["kind"], hang=True))
        moved = [0.]
        for L in [r["p"] for r in S["roads"]] + S["walk"]:
            for c in L:
                if R.contains(shapely.Point(c[:2])): z = float(P.top(np.array([c[:2]]))[0]); z = c[2] if not P.hole and abs(z - c[2]) > 2 else z; moved.append(abs(z - c[2])); c[2] = round(z, 2)       # what passes under the wide bridge stays there
        n = len(S["parked"]); S["parked"] = [c for c in S["parked"] if not P.strip.buffer(3).contains(shapely.Point(c[:2]))]; n -= len(S["parked"])       # the survey caught them driving over
        for c in S["parked"]:
            if R.contains(shapely.Point(c[:2])): c[2] = round(float(P.surface(np.array([c[:2]]))[0]), 2)
        k = shapely.contains_xy(R, *tx.T); hit = shapely.contains_xy(P.rect(.6).union(P.corridor(.5, 5)) if P.hole else P.rect(.6), *tx.T); gone |= hit; tr[2, k] = P.surface(tx[k]) * 20 if k.any() else 0; print(P.id, "traffic moved up or down by at most %.2f m," % max(moved), int(hit.sum()), "trees in the way,", int(k.sum()), "near,", n, "parked cars taken off")
        res[str(P.id)] = dict(deck_width_m=round(P.w, 1), deck_height_m=round(float(P.f[0]), 1), survey_off_the_deck_m=round(P.fit, 3)); P.hole and res[str(P.id)].update(floor_m=[round(float(P.fz[3]), 1), round(float(P.fz[4]), 1)], opening_m=round(P.hi - P.lo, 1), clearance_m=round(float(min(P.deck(P.xy(P.fs[j], (P.lo + P.hi) / 2))[0] - THICK - P.fz[j] for j in (3, 4))), 1))
    (OUT / "scene.json").write_text(json.dumps(S, separators=(",", ":"), ensure_ascii=False)); A["t"] = export.split(np.round(tr[:, ~gone]).astype("i2").copy()); M["n"] = int((~gone).sum()); print("trees taken out, by kind", np.bincount(tr[5, gone].astype(int), minlength=4).tolist()); export.pack("trees", A, M)
    f = OUT.parent / "region" / "trips.bin.gz"; A, M = read(f); q = np.split(whole(A["p"], "<i4").reshape(3, -1), np.cumsum(A["n"])[:-1], axis=1); tubes = [t["tubes"] for t in M["trips"]]
    for t, (u, m) in enumerate(zip(q, M["trips"])):
        a = np.cumsum(u, axis=1); xyz = np.column_stack([a[0] / 8, a[1] / 8, a[2] / 20])
        for P, R in zip(PS, rings):
            k = np.nonzero(shapely.contains_xy(R, xyz[:, 0], xyz[:, 1]))[0]
            if not len(k): continue
            up = shapely.contains_xy(P.strip, *xyz[k, :2].T); z = P.top(xyz[k, :2]); z = z if P.hole else np.where(np.abs(z - xyz[k, 2]) > 2, xyz[k, 2], z); print("trip", m["id"], P.id, f"points {k[0]}..{k[-1]}, {up.sum()} on the deck, height off by {np.abs(z - xyz[k, 2]).max():.2f} m, in a tube", [t for t in m["tubes"] if t[0] <= k[-1] and t[1] >= k[0]]); a[2, k] = np.round(z * 20)
        q[t] = np.diff(a, axis=1, prepend=0)
    A["p"] = export.split(np.concatenate(q, axis=1).ravel().astype("i4")); export.OUT = f.parent; export.pack("trips", A, M)
    (ROOT / "results" / "underpasses.json").write_text(json.dumps(res, indent=1) + "\n"); print(json.dumps(res))
if __name__ == "__main__": main()
