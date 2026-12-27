"""Surveyed kerbs: straight outlines of the roads for raised kerbs near the camera. Reads the page's own lines and ground pictures, so it needs none of the large raw files.

  python3 kerbs.py fetch              raw/nvdb/*.json.gz: kerbs, lowered kerbs, traffic islands and crosswalks of the national road database (NVDB, Statens vegvesen, NLOD 2.0)
  python3 kerbs.py build [I,J ...]    work/kerbs/I_J.pkl and .bin.gz: the outlines of 1 km tiles, in the format that shared/edges.js draws and shared/raised.js raises
  python3 kerbs.py publish            data/region/edges/ on the page, and their names in data/region/index.json
  python3 kerbs.py report             results/kerbs.json: the counts quoted in RESULTS.md

A road starts as its line in OpenStreetMap with its usual width. Where a surveyed kerb runs along it, that side moves to the kerb; short gaps between two kerbs are bridged; at a junction the kerbs
themselves close off the corner. A road without a surveyed kerb keeps its line and width. An edge counts as a kerb where one was surveyed, or where the street has a sidewalk in OpenStreetMap.
The outlines of the country's own map of roads (FKB-Veg) are not open data and are not used."""
import gzip, hashlib, io, json, pickle, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import cv2, numpy as np, shapely, shapely.ops
from PIL import Image
from shapely.geometry import LineString, Point, Polygon, box
from common import *
from _lib import waytiles as W
NV, MADE, REG = ROOT / "raw" / "nvdb", ROOT / "work" / "kerbs", WEB / "data" / "region"
TOWNS, TYPES = (4601, 4631, 4627, 4626, 4630), (9, 10, 49, 174)      # Bergen, Alver, Askøy, Øygarden, Osterøy
C, HALF, EDGE = 1000, 500, 45                       # size of a tile, and how far beyond it the roads are worked out
HERO = {"": (-1500, -1700, 1700, 1500), "flatoy/": (-3300, 13960, -100, 17160)}

# ---- the road database -----------------------------------------------------------------------------------------------------
def fetch():
    NV.mkdir(parents=True, exist_ok=True)
    def one(q):
        t, k = q; f = NV / f"{t}_{k}.json.gz"; out = []; u = f"https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4/vegobjekter/{t}?" + urllib.parse.urlencode(dict(kommune=k, inkluder="egenskaper,geometri", srid=5972, antall=1000))
        if f.exists(): return
        while u:
            for n in range(6):
                try: d = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA, "X-Client": "geodata-fetch", "Accept": "application/json"}), timeout=90).read()); break
                except (OSError, ValueError): time.sleep(2 * 2 ** n)
            else: raise SystemExit(f"no answer for {t} in {k}")
            for o in d["objekter"]: g = o.get("geometri") or {}; out.append(dict(id=o["id"], wkt=g.get("wkt"), own=g.get("egengeometri"), e={e["navn"]: e.get("verdi") for e in o.get("egenskaper", []) if "verdi" in e}))
            m = d["metadata"]; u = m["neste"]["href"] if m.get("neste") and m["returnert"] else None
        f.write_bytes(gzip.compress(json.dumps(out, ensure_ascii=False).encode())); print(t, k, len(out), flush=True)
    with ThreadPoolExecutor(3) as p: list(p.map(one, [(t, k) for t in TYPES for k in TOWNS]))
def load(t): return [(q["e"], shapely.transform(shapely.force_2d(shapely.from_wkt(q["wkt"])), lambda c: c - ORIGIN)) for k in TOWNS for q in json.loads(gzip.decompress((NV / f"{t}_{k}.json.gz").read_bytes())) if q["wkt"] and q["own"]]

# ---- what the page has -----------------------------------------------------------------------------------------------------
def split(a): return np.frombuffer(np.ascontiguousarray(a).tobytes(), "u1").reshape(-1, a.dtype.itemsize).T.copy()
def join(s, t="<i2"): return np.frombuffer(s.reshape(s.shape[0], -1).T.tobytes(), t)
def unpack(b): b = gzip.decompress(b); n = int(np.frombuffer(b[:4], "<u4")[0]); h = json.loads(b[4:4 + n]); return {k: np.frombuffer(b, t, int(np.prod(s)), 4 + n + o).reshape(s) for k, (t, s, o) in h["arrays"].items()}, h["meta"]
def lines(folder=REG / "ways"):
    out = []
    for f in sorted(folder.glob("*.bin.gz")):
        i, j = map(int, f.name.split(".")[0].split("_")); a, _ = unpack(f.read_bytes()); X, Y = join(a["p"].reshape(4, -1), "<i4").reshape(2, -1); o = 0
        for k, n, w in zip(a["k"], a["n"].tolist(), a["w"]): out.append((int(k), w / 10, np.column_stack([np.cumsum(X[o:o + n]) / 10 + i * W.SIZE, np.cumsum(Y[o:o + n]) / 10 + j * W.SIZE]))); o += n
    return out
PIC = {}
def picture(b):
    """Metres inside road or parking at 1 m a pixel, from the ground pictures that the page draws beyond the reach of the sharp edges."""
    x0, y0, x1, y1 = map(int, b); out = np.full((y1 - y0, x1 - x0), -5., "f4")
    def put(name, load, q):
        if q[0] >= x1 or q[2] <= x0 or q[1] >= y1 or q[3] <= y0: return
        if name not in PIC: PIC[name] = load()
        a = PIC[name]
        if a is None: return
        x, y = np.meshgrid(np.arange(max(x0, q[0]), min(x1, q[2])) + .5, np.arange(max(y0, q[1]), min(y1, q[3])) + .5); s = a.shape[0] / (q[2] - q[0]); v = cv2.remap(a, ((x - q[0]) * s - .5).astype("f4"), ((q[3] - y) * s - .5).astype("f4"), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); out[(y - y0).astype(int), (x - x0).astype(int)] = v
    read = lambda im: (np.asarray(im.convert("RGB"))[..., 0] / 255 - .50196).astype("f4") * 10.625
    for i in range(x0 // 2000, (x1 - 1) // 2000 + 1):
        for j in range(y0 // 2000, (y1 - 1) // 2000 + 1):
            f = REG / f"{i}_{j}.bin.gz"; put(f.name, lambda: read(Image.open(io.BytesIO(unpack(f.read_bytes())[0]["g"].tobytes()))) if f.exists() else None, (i * 2000, j * 2000, i * 2000 + 2000, j * 2000 + 2000))
    for n, q in HERO.items(): put(n, lambda: read(Image.open(WEB / "data" / n / "groundA.webp")), q)
    return out

# ---- each side of a road moved to its kerb -----------------------------------------------------------------------------------
class Segments:
    """Pieces of lines to be hit by rays."""
    def __init__(self, L): self.s = np.vstack([np.stack([c[:-1], c[1:]], 1) for c in L]); self.of = np.repeat(np.arange(len(L)), [len(c) - 1 for c in L]); self.t = shapely.STRtree(shapely.linestrings(self.s))
    def hit(self, p, d, far, near=0, other=None):
        """How far it is from the points p along the directions d to the next piece that runs across the ray. other: the line each ray starts from, which does not count."""
        out = np.full(len(p), np.inf); a, b = self.t.query(shapely.linestrings(np.stack([p, p + d * np.reshape(far, (-1, 1))], 1))); s = self.s[b]; e = s[:, 1] - s[:, 0]; q = s[:, 0] - p[a]; r = d[a]; D = r[:, 0] * e[:, 1] - r[:, 1] * e[:, 0]; ok = np.abs(D) > .82 * np.hypot(*e.T); D = np.where(ok, D, 1); t = (q[:, 0] * e[:, 1] - q[:, 1] * e[:, 0]) / D; ok &= t > np.broadcast_to(near, len(p))[a]
        if other is not None: ok &= self.of[b] != other[a]
        np.minimum.at(out, a[ok], t[ok]); return out
def dense(c, step=3.):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; u = np.unique(np.r_[np.linspace(0, s[-1], max(2, int(np.ceil(s[-1] / step)) + 1)), s]); u = u[np.r_[True, np.diff(u) > 1e-3]]; at = lambda v: np.column_stack([np.interp(v, s, c[:, k]) for k in (0, 1)]); a = at(np.minimum(u + 1.5, s[-1])) - at(np.maximum(u - 1.5, 0)); a /= np.maximum(np.hypot(*a.T), 1e-9)[:, None]; return at(u), np.column_stack([-a[:, 1], a[:, 0]]), u
def settle(u, d, h):
    """The width of one side along a road: the measured one, carried across gaps of up to 45 m, and back to the usual one within 15 m of the last kerb. And which places were measured."""
    ok = np.isfinite(d)
    if ok.sum() > 2: near = np.abs(u[:, None] - u[None]) < 14; m = np.array([np.median(d[k & ok]) if (k & ok).sum() > 2 else np.nan for k in near]); ok &= np.abs(d - m) < 1.1
    if ok.sum() < 3: return np.full(len(u), h), np.zeros(len(u), bool)
    v, w = u[ok], d[ok]; k = np.searchsorted(v, u).clip(1, len(v) - 1); a, b = v[k - 1], v[k]; f = np.interp(u, v, w); far = np.minimum(np.abs(u - a), np.abs(u - b)); inside = (u >= v[0]) & (u <= v[-1]) & (b - a < 45); out = np.where(inside, f, h + (np.where(np.abs(u - a) < np.abs(u - b), w[k - 1], w[k]) - h) * np.clip(1 - far / 15, 0, 1)); out[ok] = d[ok]; return out, ok
def sides(L, K):
    """For every street: points along it, their directions, the width to the left and to the right, and which were measured."""
    S = [k for k, (f, w, p) in enumerate(L) if not f & (W.FOOT | W.TUNNEL | W.SERVICE)]; kerb, mid = Segments([np.array(g.coords) for g in K]), Segments([L[k][2] for k in S]); near = shapely.STRtree(K); out = {}
    Q = [(n, k) for n, k in enumerate(S) if len(near.query(LineString(L[k][2]), predicate="dwithin", distance=L[k][1] / 2 + 3.5))]; D = [dense(L[k][2]) for _, k in Q]; p, n, u = (np.concatenate([d[q] for d in D]) for q in range(3)); m = np.array([len(d[2]) for d in D]); h = np.repeat([L[k][1] / 2 for _, k in Q], m); own = np.repeat([a for a, _ in Q], m); E = []
    for s in (1, -1): far = h + 3.5; d = kerb.hit(p, n * s, far, np.maximum(1.3, .45 * h)); stop = mid.hit(p, n * s, far, .8, own); E.append(np.where(d < np.minimum(far, stop - .4), d, np.nan))
    for (_, k), a, z in zip(Q, np.r_[0, np.cumsum(m)], np.cumsum(m)):
        l, r = (settle(u[a:z], e[a:z], L[k][1] / 2) for e in E)
        if l[1].any() or r[1].any(): out[k] = p[a:z], n[a:z], u[a:z], l[0], r[0], l[1], r[1]
    return out
def strip(p, n, l, r):
    """The road as an area: a quad for each step, and a disc where the line bends."""
    a, b = p + n * l[:, None], p - n * r[:, None]; q = shapely.polygons(np.stack([a[:-1], a[1:], b[1:], b[:-1]], 1)); q = np.where(shapely.is_valid(q), q, shapely.convex_hull(q)); return shapely.union_all(q).buffer(.02, join_style="mitre")
def parts(g, least=0): return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > least] if g.geom_type != "GeometryCollection" else [q for p in g.geoms for q in parts(p, least)]
def merge(G): G = [g for g in G if not g.is_empty]; return shapely.union_all(G) if G else Polygon()

# ---- one tile ----------------------------------------------------------------------------------------------------------------
A = {}
def ready():
    """What all tiles need: the lines, the kerbs, and the sides of the streets."""
    f = MADE / "sides.pickle"
    if not f.exists():
        L = lines(); K = [g for _, g in load(9)]; K = [s for g in K for s in shapely.get_parts(g) if s.geom_type == "LineString" and s.length > .5]; I = [p for e, g in load(49) if e.get("Utforming", "").startswith("Fysisk m kantstein") for p in parts(shapely.make_valid(g), 1.)]; cross = [g.centroid for _, g in load(174)]; low = [(g, float(e.get("Lengde") or 0)) for e, g in load(10)]
        t = time.time(); S = sides(L, K + [LineString(r.coords) for p in I for r in (p.exterior, *p.interiors)]); print(len(S), "of", sum(not f & (W.FOOT | W.TUNNEL | W.SERVICE) for f, _, _ in L), "streets have a kerb beside them;", round(time.time() - t), "s", flush=True); MADE.mkdir(parents=True, exist_ok=True); f.write_bytes(pickle.dumps(dict(L=L, K=K, I=I, cross=cross, low=low, S=S)))
    A.update(pickle.loads(f.read_bytes())); A["g"] = np.array([LineString(p) for _, _, p in A["L"]]); A["t"] = shapely.STRtree(A["g"]); A["kt"] = shapely.STRtree(A["K"]); A["it"] = shapely.STRtree(A["I"]); A["ct"] = shapely.STRtree(A["cross"]); A["lt"] = shapely.STRtree([g for g, _ in A["low"]])
def corners(U, r):
    """The rounded corners between two edges that meet at a junction. What lies between two roads side by side stays open."""
    return [p for p in parts(U.buffer(r).buffer(-r).difference(U), .05) if p.area < 2.2 * r * r]
def ends(K, U):
    """Short lines that lead from the end of a kerb to the edge of the road, slanting on in the direction of the kerb."""
    out = []; b = U.boundary; shapely.prepare(b)
    for g in K:
        c = np.array(g.coords)
        if np.hypot(*(c[0] - c[-1])) < .05: continue
        for e, q in ((c[0], c[min(len(c) - 1, 2)]), (c[-1], c[max(-len(c), -3)])):
            d = b.distance(Point(e))
            if .02 < d < 3: v = (e - q) / max(np.hypot(*(e - q)), 1e-6); z = np.array(shapely.ops.nearest_points(b, Point(e + v * 2.5 * d))[0].coords[0]); out.append(LineString([e, z + (z - e) / max(np.hypot(*(z - e)), 1e-6) * .02]))
    return out
def road(U, K, mid, foot):
    """The area of the roads after the kerbs have cut it: strips of road beyond a kerb go, and what lies between the road and a kerb a little farther out comes in."""
    if not K: return U
    kk = shapely.union_all(K); F = np.array(list(shapely.ops.polygonize(shapely.union_all([U.boundary, kk, *ends(K, U)])))); shapely.prepare(U); inside = shapely.contains(U, shapely.point_on_surface(F)); rim = shapely.boundary(F); long = shapely.length(rim); fine = shapely.area(F); near = merge(list(shapely.buffer(K, .03, cap_style="flat"))); shapely.prepare(near); touch = shapely.intersects(near, rim); share = np.zeros(len(F)); share[touch] = shapely.length(shapely.intersection(rim[touch], near)) / long[touch]; wide = 2 * fine / long
    street = np.zeros(len(F)); path = np.zeros(len(F))
    for G, v in ((mid, street), (foot, path)):
        if len(G): a, b = shapely.STRtree(G).query(F, predicate="intersects"); np.add.at(v, a, shapely.length(shapely.intersection(F[a], np.array(G)[b])))
    keep = np.where(inside, ~((street < .5) & (share > .3) & (wide < 5)), (share > .25) & (share < .97) & (wide < 2.6) & (fine < 500) & (path < 3) & (street < .5)); return merge(list(F[keep]))
def tidy(g, r=.12): return g.buffer(r, join_style="mitre").buffer(-2 * r, join_style="mitre").buffer(r, join_style="mitre")
def outline(i, j):
    b = box(i * C - EDGE, j * C - EDGE, i * C + C + EDGE, j * C + C + EDGE); L, S = A["L"], A["S"]; q = np.sort(A["t"].query(b, predicate="intersects")); drive, foot, mid, old, walk, bare = [], [], [], [], [], []
    for k in q:
        f, w, p = L[k]; g = A["g"][k]
        if f & W.FOOT:
            if not f & (W.TUNNEL | W.BRIDGE): foot.append((w, g))
            continue
        if f & (W.TUNNEL | W.BRIDGE): continue
        s = strip(*[S[k][n] for n in (0, 1, 3, 4)]) if k in S else g.buffer(w / 2, cap_style="flat"); e = [Point(c).buffer(min(S[k][3][n], S[k][4][n]) if k in S else w / 2, 12) for n, c in ((0, p[0]), (-1, p[-1]))]; s = shapely.union_all([s, *e]).intersection(b); drive.append(s); mid.append(g); old.append(g.buffer(w / 2 + .9)); (walk if f & W.KERB else bare).append(s)
    if not drive or all(g.is_empty for g in drive): return None
    # under the first two metres of a bridge or a tunnel the road goes on, so that its edge does not run across it
    for k in q:
        f, w, p = L[k]
        if f & (W.TUNNEL | W.BRIDGE) and not f & W.FOOT:
            g = A["g"][k]; m = 2.5 if f & W.BRIDGE else 1.
            for s in ([g] if g.length < 2 * m else [shapely.ops.substring(g, 0, m), shapely.ops.substring(g, g.length - m, g.length)]): drive.append(s.buffer(w / 2, cap_style="flat").intersection(b))
    U = merge(parts(merge(drive)))
    if U.is_empty: return None
    U = merge([U, *corners(U, 3.6)]); U = merge([U, *corners(U, 1.8)])
    # car parks, which only the ground picture has
    n = int(C + 2 * EDGE); lot = (picture(b.bounds) > .4).astype("u1"); z = np.zeros_like(lot)
    for g in old:
        for h in parts(g): cv2.fillPoly(z, [np.round(np.column_stack([np.array(h.exterior.coords)[:, 0] - b.bounds[0] - .5, np.array(h.exterior.coords)[:, 1] - b.bounds[1] - .5]) * 256).astype("i4")], 1, shift=8)
    lot = cv2.morphologyEx(lot & ~z & 1, cv2.MORPH_OPEN, np.ones((3, 3), "u1")); lots = [Polygon(c[:, 0] + [b.bounds[0] + .5, b.bounds[1] + .5]).buffer(2.1).simplify(.5) for c in cv2.findContours(lot, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0] if len(c) > 12]; lots = merge([g for g in lots if g.area > 60])
    reach = U.buffer(4.5); K = [s for k in A["kt"].query(b) for s in shapely.get_parts(shapely.intersection(A["K"][k], reach)) if s.geom_type == "LineString" and s.length > .4]; I = [A["I"][k] for k in A["it"].query(b)]; mids = shapely.union_all(mid); I = [g for g in I if g.intersection(mids).length < 3]
    R = road(U, K, mid, [g for _, g in foot]); R = R.difference(merge(I)) if I else R; R = merge(parts(tidy(R), 6)); R = merge([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 1.5]) for p in parts(R)]).simplify(.04); car = merge(parts(tidy(merge([R, merge([R, lots]).buffer(1.1).buffer(-1.1).intersection(lots.buffer(1.5))]), .2), 6)).simplify(.04) if not lots.is_empty else R
    kerb = merge([merge(list(shapely.buffer(K, .4, cap_style="flat"))) if K else Polygon(), merge([shapely.LinearRing(g.exterior).buffer(.4) for g in I]), merge([g.buffer(1.2) for g in walk]).difference(merge([g.buffer(1.) for g in bare])), *beside(R, foot)]); return dict(road=R, car=car, kerb=kerb, foot=foot, K=K)
def cut(g, i, j, soft):
    """The outline as lines with the inside on the left, cut at the edge of the tile: points in 1/32 m from its middle, and for each step whether it has a kerb."""
    out = []; b = box(i * C, j * C, i * C + C, j * C + C); shapely.prepare(b); q = shapely.get_coordinates(shapely.intersection(g.boundary, soft.boundary)); t = shapely.STRtree(shapely.points(q)) if len(q) else None
    for p in parts(g):
        p = shapely.geometry.polygon.orient(p)
        for r in (p.exterior, *p.interiors):
            c = np.array(r.coords); L = [c] if b.contains(r) else [np.array(s.coords) for s in shapely.get_parts(shapely.line_merge(shapely.intersection(LineString(c), b), directed=True)) if s.geom_type == "LineString"]
            for c in L:
                k = t.query(LineString(c), predicate="dwithin", distance=.01) if t else []
                if len(k): l = LineString(c); at = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; u = shapely.line_locate_point(l, shapely.points(q[k])); u = u[np.abs(u[:, None] - at[None]).min(1) > .2]; o = np.argsort(np.r_[at, u], kind="stable"); c = np.vstack([c, shapely.get_coordinates(shapely.line_interpolate_point(l, u)).reshape(-1, 2)])[o]
                c = np.round((c - [i * C + HALF, j * C + HALF]) * 32).astype(int); c = c[np.r_[True, np.any(np.diff(c, axis=0) != 0, axis=1)]]
                if len(c) > 1: out.append(c)
    if not out: return out, []
    shapely.prepare(soft); E = []
    for c in out: m = (c[:-1] + c[1:]) / 64 + [i * C + HALF, j * C + HALF]; E.append(np.r_[shapely.contains_xy(soft, *m.T), False].astype("u1"))
    return out, E
def beside(g, foot):
    """The pieces of edge that have a footpath right behind them, less than 1.2 m away and in the same direction, as thin areas."""
    F = [(np.array(f.coords), w) for w, f in foot if w >= 1.5]
    if not F or g.is_empty: return []
    S = np.vstack([np.stack([c[:-1], c[1:]], 1) for c, _ in F]); h = np.concatenate([np.full(len(c) - 1, w / 2) for c, w in F]); l = np.hypot(*(S[:, 1] - S[:, 0]).T); S, h = S[l > .3], h[l > .3]; t = shapely.STRtree(shapely.linestrings(S)); E = [np.array(shapely.segmentize(LineString(r.coords), 4).coords) for p in parts(g) for r in (p.exterior, *p.interiors)]; E = np.vstack([np.stack([c[:-1], c[1:]], 1) for c in E]); m = shapely.points(E.mean(1))
    a, b = t.query(m, predicate="dwithin", distance=1.2 + h.max()); u, v = E[a, 1] - E[a, 0], S[b, 1] - S[b, 0]; ok = (np.abs((u * v).sum(1)) > .9 * np.hypot(*u.T) * np.hypot(*v.T)) & (shapely.distance(m[a], shapely.linestrings(S)[b]) - h[b] < 1.2); k = np.unique(a[ok]); return list(shapely.buffer(shapely.linestrings(E[k]), .3, cap_style="flat"))
def dips(D, i, j):
    """Where a kerb is level with the road: short lines across it with half the width of the ramp. Paths that meet the road, crosswalks, and the lowered kerbs on record."""
    o = np.array([i * C + HALF, j * C + HALF]); e = shapely.intersection(D["car"].boundary, D["kerb"]); out = []; b = box(i * C, j * C, i * C + C, j * C + C)
    if e.is_empty: return out
    near = e.buffer(2.5); shapely.prepare(near); shapely.prepare(e)
    def add(p, q, w): out.append([*p, *q, w])
    for w, g in D["foot"]:
        if not near.intersects(g): continue
        c = np.array(g.coords)
        for a, z in ((0, 1), (-1, -2)): v = c[a] - c[z]; c[a] = c[a] + v / max(np.hypot(*v), 1e-6) * 2.5
        for p, q in zip(c, c[1:]):
            if e.intersects(LineString([p, q])): add(p, q, min(w, 4) / 2)
    mids = A["g"]
    for k in A["ct"].query(b):
        p = A["cross"][k]; n = A["t"].query_nearest(p); n = [m for m in n if not A["L"][m][0] & W.FOOT]
        if not n or mids[n[0]].distance(p) > 6: continue
        g = mids[n[0]]; s = g.project(p); a, z = (np.array(g.interpolate(max(0, min(g.length, s + d))).coords[0]) for d in (-1, 1)); v = (z - a) / max(np.hypot(*(z - a)), 1e-6); c = np.array(p.coords[0]); add(c - [-v[1] * 11, v[0] * 11], c + [-v[1] * 11, v[0] * 11], 1.7)
    for k in A["lt"].query(b):
        g, l = A["low"][k]; p = g.interpolate(.5, normalized=True) if g.geom_type == "LineString" else g.centroid
        if e.distance(p) > 1.2: continue
        c = np.array(shapely.ops.nearest_points(e, p)[0].coords[0]); a = np.array(shapely.ops.nearest_points(e, Point(c + [.3, .3]))[0].coords[0]) - c; a = a if np.hypot(*a) > .05 else np.array(shapely.ops.nearest_points(e, Point(c - [.3, -.3]))[0].coords[0]) - c; r = np.hypot(*a)
        if r > .02: v = np.array([-a[1], a[0]]) / r; add(c - v, c + v, float(np.clip((g.length or l or 2) / 2, .7, 4)))
    return [q for q in out if max(abs(np.array(q[:4]) - [*o, *o])) < 1000]
def pack(D, i, j):
    a, ka = cut(D["car"], i, j, D["kerb"]); o = np.array([i * C + HALF, j * C + HALF])
    if not a: return None
    X = np.array([[*(np.array(q[:2]) - o), *(np.array(q[2:4]) - o), q[4]] for q in dips(D, i, j)]).reshape(-1, 5); Z = dict(p=split(np.vstack([np.diff(c, axis=0, prepend=[[0, 0]]) if n == 0 else np.vstack([c[:1] - a[n - 1][-1:], np.diff(c, axis=0)]) for n, c in enumerate(a)]).astype("<i2").T.copy()), n=np.array([len(c) for c in a]).astype("<u2"), k=np.zeros(len(a), "u1"), e=np.packbits(np.concatenate(ka)), x=split(np.round(X[:, :4] * 16).astype("<i2").T.copy()), xw=np.round(X[:, 4] * 10).astype("u1"))
    return W.pack(Z, dict(cell=[i, j])), any(k.any() for k in ka)
def one(k):
    cv2.setNumThreads(1); i, j = map(int, k.split("_"))
    try:
        D = outline(i, j); z = pack(D, i, j) if D else None
        for f in (MADE / f"{k}.pkl", MADE / f"{k}.bin.gz"): f.unlink(missing_ok=True)
        if z is None: return k, 0, "", 0
        z, kerb = z
        (MADE / f"{k}.pkl").write_bytes(pickle.dumps({n: shapely.to_wkb(D[n]) for n in ("road", "car", "kerb")})); (MADE / f"{k}.bin.gz").write_bytes(z); return k, len(z), "", kerb
    except Exception: import traceback; return k, 0, traceback.format_exc()[-900:], 0
def hash2(a, b): m = 0xffffffff; h = (np.asarray(a, "i8") * 374761393 + np.asarray(b, "i8") * 668265263) & m; h = ((h ^ h >> 13) * 1274126177) & m; return (h ^ h >> 16) / 4294967296        # the page's hash, which places the trees of a dense wood
def aside(k):
    """Lamp posts and trees of one square of the page that stand in a corrected road, or closer to it than 0.6 m, and where they go: a list of number, x and y in 1/8 m from the middle of the square. A tree with more than 5 m to go is left out, which a number of its own says."""
    i, j = map(int, k.split("_")); R = [shapely.from_wkb(pickle.loads(f.read_bytes())["road"]) for a in (0, 1) for b in (0, 1) if (f := MADE / f"{2 * i + a}_{2 * j + b}.pkl").exists()]; out = {}
    if not R: return k, out
    A, _ = unpack((REG / f"{k}.bin.gz").read_bytes()); road = merge(R); near = road.buffer(.6); shapely.prepare(near); rim = near.boundary; shapely.prepare(road); o = np.array([i * 2000 + 1000, j * 2000 + 1000])
    def move(p, far):
        q = []
        for n in np.nonzero(shapely.contains_xy(near, *p.T))[0]:
            e = np.array(shapely.ops.nearest_points(rim, Point(p[n]))[0].coords[0]); d = np.hypot(*(e - p[n])); v = np.round((e + (e - p[n]) / max(d, 1e-6) * .1 - o) * 8).astype(int)
            if far or d < 5: q += [int(n), int(v[0]), int(v[1])]
            else: q += [int(n), 9999, 0]
        return q
    if "l" in A and (q := move(join(A["l"]).reshape(2, -1).T / 8 + o, True)): out["l"] = q
    t = A["t"].reshape(320, 320); m = np.pad(t > 0, 1, mode="edge").astype(int); wood = sum(m[1 + a:321 + a, 1 + b:321 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)) > 4; r, c = np.nonzero(t); z = np.full(t.shape, -1); z[(t > 0) & ~wood] = A["ts"][:int(((t > 0) & ~wood).sum())]; s = z[r, c]
    fx, fy = np.where(s < 0, hash2(i * 8191 + c, j * 131071 + r), ((s & 7) + .5) / 8), np.where(s < 0, hash2(r + 77, c + i), ((s >> 3) + .5) / 8); p = np.column_stack([i * 2000 + (c + fx) * 6.25, j * 2000 + 2000 - (r + fy) * 6.25]); q = move(p, False)
    if q: out["t"] = q
    out["n"] = [len(p), int(shapely.contains_xy(road, *p.T).sum())]; return k, out
def grown(name, D, boxes):
    """The same for the trees of a detailed area, in its own units of 1/10 m."""
    A, m = unpack((D / "trees.bin.gz").read_bytes()); t = join(A["t"]); n = len(t) // 6; o = np.array(m.get("origin", [0, 0])); p = np.stack([t[:n], t[n:2 * n]], 1) / 10 + o; q = []
    for x0, y0, x1, y1 in boxes:
        R = merge([shapely.from_wkb(pickle.loads(f.read_bytes())["road"]) for i in range(x0 // 1000, x1 // 1000 + 1) for j in range(y0 // 1000, y1 // 1000 + 1) if (f := MADE / f"{i}_{j}.pkl").exists()]); near = R.buffer(.6); shapely.prepare(near); rim = near.boundary
        for k in np.nonzero(shapely.contains_xy(near, *p.T) & (p > [x0, y0]).all(1) & (p < [x1, y1]).all(1))[0]: e = np.array(shapely.ops.nearest_points(rim, Point(p[k]))[0].coords[0]); d = e - p[k]; q += [int(k), *(int(v) for v in np.round((e + d / max(np.hypot(*d), 1e-6) * .1 - o) * 10))]
    return q
def tiles():
    """1 km tiles of the page: the quarters of its squares and what the two detailed areas cover."""
    q = {(2 * int(a) + u, 2 * int(b) + v) for a, b in (k.split("_") for k in json.loads((REG / "index.json").read_text())["cells"]) for u in (0, 1) for v in (0, 1)} | {(i, j) for x0, y0, x1, y1 in HERO.values() for i in range(x0 // C, (x1 - 1) // C + 1) for j in range(y0 // C, (y1 - 1) // C + 1)}; return [f"{i}_{j}" for i, j in sorted(q)]
def build(only):
    ready(); t = time.time(); J = only or tiles(); n = size = bad = 0; have = set()
    with Pool(4) as p:
        for a, (k, z, e, s) in enumerate(p.imap_unordered(one, J, chunksize=2)):
            n += z > 0; size += z; bad += bool(e)
            if e: print(k, e, flush=True)
            if s: have.add(k)
            if a % 200 == 199: print(a + 1, f"{time.time() - t:.0f}s", flush=True)
    if not only: (MADE / "kerbs.json").write_text(json.dumps(sorted(have)))
    print(n, "of", len(J), "tiles have a road,", len(have), "a kerb;", round(size / 1e6, 2), "MB;", bad, "failed;", round(time.time() - t), "s"); return bad
def publish():
    """The outlines and the list of what moves aside, onto the page."""
    I = json.loads((REG / "index.json").read_text()); D = REG / "edges"; D.mkdir(exist_ok=True); names = {}
    for f in MADE.glob("*_*.bin.gz"): b = f.read_bytes(); k = f.name.split(".")[0]; names[k] = hashlib.sha256(b).hexdigest()[:8]; g = D / f"{k}-{names[k]}.bin.gz"; g.exists() or g.write_bytes(b)
    keep = {f"{k}-{h}.bin.gz" for k, h in names.items()}
    for f in D.glob("*.bin.gz"): f.name in keep or f.unlink()
    with Pool(4) as p: S = {k: q for k, q in p.imap_unordered(aside, list(I["cells"]), chunksize=4) if q}
    n = {a: sum(len(q.get(a, [])) // 3 for q in S.values()) for a in "lt"}; gone = sum(q["t"][1::3].count(9999) for q in S.values() if "t" in q); trees = np.sum([q.pop("n") for q in S.values()], 0); I["edges"] = dict(sorted(names.items())); I["kerbs"] = json.loads((MADE / "kerbs.json").read_text()); I["aside"] = {k: S[k] for k in sorted(S) if S[k]} | dict(town=grown("town", REG.parent, [(-1500, -1700, 1700, 1500)]), flatoy=grown("flatoy", REG.parent / "flatoy", [(-3300, 13960, -100, 17160)]))
    (REG / "index.json").write_text(json.dumps(I, ensure_ascii=False, separators=(",", ":"))); print(len(names), "outlines,", len(I["kerbs"]), "with a kerb;", n["l"], "lamp posts and", n["t"] - gone, "trees move,", gone, "trees go, of", int(trees[0]), "of which", int(trees[1]), "stood in a road; index", (REG / "index.json").stat().st_size // 1000, "KB;", *(f"{a}: {len(I['aside'][a]) // 3} trees" for a in ("town", "flatoy")))
def follow(t):
    """One tile for the report: metres of edge and kerb, and how far the surveyed kerbs beside a street lie from the edge the page draws now and from the one worked out from the middle line."""
    i, j = map(int, t.split("_")); D = {n: shapely.from_wkb(g) for n, g in pickle.loads((MADE / f"{t}.pkl").read_bytes()).items()}; b = box(i * C, j * C, i * C + C, j * C + C); e = D["road"].boundary; drawn = shapely.intersection(D["car"].boundary, D["kerb"]).intersection(b); known = shapely.union_all([A["K"][n].intersection(b.buffer(1)).buffer(.25) for n in A["kt"].query(b)]); o = dict(edge=e.intersection(b).length, mapped=sum(A["K"][n].intersection(b).length for n in A["kt"].query(b)), kerb=drawn.length, on_survey=drawn.intersection(known).length, new=[], old=[])
    P = [p for n in A["kt"].query(b) for p in shapely.line_interpolate_point(A["K"][n], np.arange(1, A["K"][n].length, 4)) if b.contains(p)]; S = [n for n in A["t"].query(b) if not A["L"][n][0] & (W.FOOT | W.TUNNEL | W.SERVICE | W.BRIDGE)]
    if P and S:
        P = np.array(P); T = shapely.STRtree(A["g"][S]); h = np.array([A["L"][n][1] / 2 for n in S]); a, c = T.query(P, predicate="dwithin", distance=9); d = shapely.distance(P[a], A["g"][S][c]) - h[c]; near = np.zeros(len(P), bool); near[a[d < 3.5]] = True; old = np.full(len(P), 99.); np.minimum.at(old, a, np.abs(d)); o |= dict(new=shapely.distance(e, P[near]).tolist(), old=old[near].tolist())
    return o
def report():
    ready(); I = json.loads((REG / "index.json").read_text()); L = [g for _, g in load(9)]
    with Pool(4) as p: R = list(p.imap_unordered(follow, [f.stem for f in MADE.glob("*_*.pkl")], chunksize=4))
    n, o = (np.concatenate([r[k] for r in R]) for k in ("new", "old")); km = lambda v: round(sum(v) / 1000); share = lambda d: {f"within_{int(v * 100)}_cm": round(float((d < v).mean()), 3) for v in (.1, .25, .5, 1)}; S = [q for k, q in I["aside"].items()]
    q = dict(surveyed_kerb_km=km(g.length for g in L), surveyed_on_page_km=km(r["mapped"] for r in R), tiles=len(I["edges"]), tiles_with_kerb=len(I["kerbs"]), megabytes=round(sum(f.stat().st_size for f in (REG / "edges").glob("*.gz")) / 1e6, 1), edge_km=km(r["edge"] for r in R), kerb_km=km(r["kerb"] for r in R), kerb_on_survey_km=km(r["on_survey"] for r in R), kerb_points_checked=len(n), new_edge=share(n), old_edge=share(o), lamps_moved=sum(len(a.get("l", [])) // 3 for a in S if isinstance(a, dict)), trees_moved=sum(len(a.get("t", [])) // 3 if isinstance(a, dict) else len(a) // 3 for a in S))
    (ROOT / "results" / "kerbs.json").write_text(json.dumps(q, indent=1) + "\n"); print(json.dumps(q, indent=1))
def main(cmd, *a):
    if cmd == "fetch": fetch()
    elif cmd == "publish": publish()
    elif cmd == "report": report()
    elif cmd == "build": raise SystemExit(build([q.replace(",", "_") for q in a]) > 0)
if __name__ == "__main__": main(*sys.argv[1:])
