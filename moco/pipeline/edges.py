"""Surveyed outlines of roads, drives and sidewalks, for straight kerbs near the camera; and the published blocks put right to match them.

  python3 edges.py fetch [I,J ...]     raw/edges/I_J.pkl: the outlines of the District (Planimetrics 2023) and of Montgomery County (Impervious 2023); raw/live/: the blocks to put right
                                       and records.pickle: the shoulders of state and county roads, drain inlets and the county's urban, suburban and rural road areas
  python3 edges.py build [I,J ...]     work/edges/I_J.pkl, the outlines joined up; work/pack/I_J.bin.gz, the block with its ground picture, paint, trees, lamps and signals moved to the surveyed road
  python3 kerbs.py strips, train, find raw/edges/I_J.kerbs: which edges in the county have a kerb
  python3 edges.py tiles [I,J ...]     work/edges/I_J.bin.gz, the outlines and kerbs the page draws
  python3 edges.py lines [main]        data/ways and data/roads.bin.gz: the lines of the cars, moved to the middle of the surveyed road
  python3 edges.py publish [dry]       sends the outlines and the blocks to the bucket, then writes data/index.json
  python3 edges.py report              results/edges.json: the counts quoted in RESULTS.md

Without block names every block is done. The blocks come from results/edges-source.json, the index before this step, so a second run starts from the same ones. After a new full build (extras.py index), delete that file first.
What the survey does not show, as in Virginia, comes from the lines of OpenStreetMap with their usual widths.

For Ann Arbor (AREA=annarbor), annarbor/pipeline/streets.py writes raw/edges instead, and fetch only gets the blocks."""
import gzip, hashlib, json, pickle, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import cv2, numpy as np, scipy.ndimage as ni, shapely, shapely.ops, urllib.parse, urllib.request
from shapely.geometry import LineString, Polygon, box
from common import *
from _lib import waytiles as W

DC = "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Planimetrics_2023/MapServer/"
MC = "https://montgomeryplans.org/server9/rest/services/Overlays/Impervious_2023/MapServer/0"
SRC = ROOT / "results" / "edges-source.json"; LIVE, FETCHED, MADE = RAW / "live", RAW / "edges", WORK / "edges"
ROADS = {1050, 1060, 1090, 1091, 1093}; LOTS = {1065, 1070}; ISLANDS = {1056}       # codes of the District: road, alley, intersection and those hidden below something; drives and parking; paved islands
OWN = getattr(area, "STREETS", False)                   # the place has a script of its own that writes raw/edges (annarbor/pipeline/streets.py)
SD = 24.                                                # the ground picture holds distances in 1/24 m
T, HALF = 160, C // 2
def split(a): return np.frombuffer(np.ascontiguousarray(a).tobytes(), "u1").reshape(-1, a.dtype.itemsize).T.copy()
def join(s, t="<i2"): return np.frombuffer(s.reshape(s.shape[0], -1).T.tobytes(), t)
def unpack(b): b = gzip.decompress(b); n = int(np.frombuffer(b[:4], "<u4")[0]); h = json.loads(b[4:4 + n]); return {k: np.frombuffer(b, t, int(np.prod(s)), 4 + n + o).reshape(s) for k, (t, s, o) in h["arrays"].items()}, h["meta"]
def source():
    if not SRC.exists(): SRC.parent.mkdir(exist_ok=True); SRC.write_text(json.dumps(json.loads((OUT / "index.json").read_text())["cells"], separators=(",", ":")))
    return json.loads(SRC.read_text())
def blocks(a): return [q.replace(",", "_") for q in a if "," in q] or list(source())

# ---- the survey --------------------------------------------------------------------------------------------------------
def get(url, q=None, tries=6):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode(q).encode() if q else None, headers={"User-Agent": UA}), timeout=90) as r: b = r.read()
            if q and "error" in (d := json.loads(b)): raise OSError(str(d["error"])[:200])
            return d if q else b
        except (OSError, ValueError):
            if n == tries - 1: raise
            time.sleep(2 * 2 ** n)
def layer(u, w, code, where="1=1", lines=False):
    out, off = [], 0
    while True:
        d = get(u + "/query", dict(where=where, geometry=",".join(str(v + ORIGIN[k % 2]) for k, v in enumerate(w)), geometryType="esriGeometryEnvelope", inSR=EPSG, outSR=EPSG, spatialRel="esriSpatialRelIntersects", outFields=code, geometryPrecision=3, returnGeometry="true", resultOffset=off, resultRecordCount=2000, f="json")); f = d["features"]; off += len(f)
        for q in f:
            r = [np.array(p)[:, :2] - ORIGIN for p in (q.get("geometry") or {}).get("paths" if lines else "rings", []) if len(p) > (1 if lines else 3)]
            if r: out.append((q["attributes"][code], r))
        if not f or not d.get("exceededTransferLimit"): return out
def fetch(k):
    f = FETCHED / f"{k}.pkl"; b = LIVE / f"{k}-{source()[k]}.bin.gz"
    if not b.exists(): b.write_bytes(get(f"{PUBLIC}{STORE}/{b.name}"))
    if f.exists() or OWN: return 0
    i, j = map(int, k.split("_")); w = (i * C - 25, j * C - 25, i * C + C + 25, j * C + C + 25); D = dict(mc=layer(MC, w, "FEATURE_CODE", "FEATURE_CODE < 2000 OR FEATURE_CODE IN (6203,6204,6205)"))
    if i > 9 and j < -5: D |= dict(road=layer(DC + "10", w, "FEATURECODE"), walk=layer(DC + "11", w, "FEATURECODE"), kerb=layer(DC + "3", w, "FEATURECODE", lines=True))
    t = f.with_suffix(".part"); t.write_bytes(pickle.dumps(D)); t.rename(f); return 1
STATE = "https://services.arcgis.com/njFNhDsUCentVYJW/arcgis/rest/services/"
def records():
    """Of the whole area: the state's roads with the width of their shoulders, the inlets of its drains, and the areas the county calls urban, suburban and rural."""
    I = [tuple(map(int, k.split("_"))) for k in source()]; a, b = np.min(I, 0), np.max(I, 0); w = (a[0] * C, a[1] * C, b[0] * C + C, b[1] * C + C)
    def rows(u, names, kind="paths"):
        out, off = [], 0
        while True:
            d = get(u + "/query", dict(where="1=1", geometry=",".join(str(v + ORIGIN[k % 2]) for k, v in enumerate(w)), geometryType="esriGeometryEnvelope", inSR=EPSG, outSR=EPSG, spatialRel="esriSpatialRelIntersects", outFields=names, geometryPrecision=2, resultOffset=off, resultRecordCount=1000, orderByFields="OBJECTID", f="json")); f = d["features"]; off += len(f)
            for q in f:
                g = q.get("geometry") or {}; g = [np.array(p, float)[:, :2] - ORIGIN for p in g[kind]] if kind in g else np.array([g["x"], g["y"]]) - ORIGIN if "x" in g else None
                if g is not None: out.append((q["attributes"], g))
            if not f or len(f) < 1000 and not d.get("exceededTransferLimit"): return out
    R = dict(roads=rows(STATE + "Maryland_Bicycle_Level_of_Traffic_Stress_(LTS)_view/FeatureServer/0", "ROUTEID,SHOULDER_WD_LT,SHOULDER_WD_RT,SHOULDER_EXIST,NUMBER_THRU_LANES"), inlets=rows(STATE + "NPDES_Inventory_ReadOnly_Maryland_MDOTSHA/FeatureServer/4", "INLET_TYPE", "point"), code=rows("https://services.arcgis.com/hdlG36cOubTzNDBb/arcgis/rest/services/Road_Code_Areas_2022/FeatureServer/0", "ROADCODE", "rings"))
    (FETCHED / "records.pickle").write_bytes(pickle.dumps(R)); print({k: len(v) for k, v in R.items()}, sum(q["SHOULDER_EXIST"] == "1" for q, _ in R["roads"]), "roads with a shoulder")
def shape(rings):
    """The polygon of one feature: outer rings run clockwise, holes the other way."""
    if len(rings) == 1: p = Polygon(rings[0]); return p if p.is_valid else p.buffer(0)
    P = [(Polygon(r).buffer(0), shapely.LinearRing(r).is_ccw) for r in rings]; g = shapely.union_all([p for p, h in P if not h] or [p for p, _ in P]); return g.difference(shapely.union_all([p for p, h in P if h])) if any(not h for _, h in P) and any(h for _, h in P) else g
class Beside:
    """An area cut into its parts, so that taking it away from a line only looks at those close by."""
    def __init__(self, g):
        b = g.bounds if not g.is_empty else (0, 0, 0, 0); S = [box(x, y, x + 120, y + 120) for x in np.arange(b[0], b[2], 120) for y in np.arange(b[1], b[3], 120)]; self.p = [q for q in shapely.intersection(g, S) if not q.is_empty] if S else []; self.t = shapely.STRtree(self.p)
    def off(self, line): k = self.t.query(line, predicate="intersects"); return line.difference(shapely.union_all([self.p[q] for q in k])) if len(k) else line
def merge(gs): return shapely.union_all([g for g in gs if not g.is_empty]) if gs else Polygon()
def areas(g, least=0): return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > least] if g.geom_type != "GeometryCollection" else [q for p in g.geoms for q in areas(p, least)]

# ---- the lines of OpenStreetMap, as data/ways has them -----------------------------------------------------------------
WAYS = {}
def tile(i, j, folder=None):
    f = (folder or RAW / "ways") / f"{i}_{j}.bin.gz"
    if not f.exists(): return []
    a, _ = unpack(f.read_bytes()); p = join(a["p"].reshape(4, -1), "<i4"); X, Y = p.reshape(2, -1); out, o = [], 0
    for k, n, w in zip(a["k"], a["n"].tolist(), a["w"]): out.append((int(k), w / 10, np.column_stack([np.cumsum(X[o:o + n]) / 10 + i * W.SIZE, np.cumsum(Y[o:o + n]) / 10 + j * W.SIZE]))); o += n
    return out
def ways(w):
    b = box(*w); out = []
    for i in range(int(w[0] // W.SIZE), int(w[2] // W.SIZE) + 1):
        for j in range(int(w[1] // W.SIZE), int(w[3] // W.SIZE) + 1):
            if (i, j) not in WAYS: L = tile(i, j); WAYS[i, j] = L, shapely.STRtree([LineString(p) for _, _, p in L]) if L else None
            L, t = WAYS[i, j]; out += [L[k] for k in np.sort(t.query(b, predicate="intersects"))] if t else []
    return out

# ---- one block -----------------------------------------------------------------------------------------------------------
def outlines(k, D, M, pic):
    """road: what cars drive on, with kerbs; car: that and parking and asphalt drives; paved: the rest that is hard. And the kerbs: lines for the District, for the county a rule."""
    i, j = map(int, k.split("_")); w = (i * C - 20, j * C - 20, i * C + C + 20, j * C + C + 20); b = box(*w); L = ways(w); G = [(f, v, LineString(p).intersection(b)) for f, v, p in L]; own = "hq" in pic["D"]
    mc = [(c, shape(r)) for c, r in D["mc"]]; dc = [(c, shape(r)) for c, r in D.get("road", [])]; pick = lambda F, S: [g for c, g in F if c in S]
    road = merge(pick(mc, {1201}) + pick(dc, ROADS)); lot = merge(pick(mc, {1202}) + pick(dc, LOTS)); drive = pick(mc, {1205}); paved = merge(pick(mc, {1206, 1208, 1204, 6203, 6204, 6205}) + [shape(r) for c, r in D.get("walk", [])] + pick(dc, ISLANDS))
    # an asphalt drive is dark in the ground picture of the four blocks that had a photo; elsewhere all are taken for asphalt
    def dark(g): p = g.representative_point(); return not own or sample(pic["car"], p.x - i * C, p.y - j * C) > sample(pic["paved"], p.x - i * C, p.y - j * C)
    light = [g for g in drive if not dark(g)] + [shape(r) for r in D.get("light", [])]; lot = merge([lot] + [g for g in drive if dark(g)]); paved = merge([paved] + light)
    # a bridge hides the ground below it. Its outline is taken away between its ends, which lie under the deck, and the roads below come from their lines
    deck = []
    for q in M["bridges"]:
        g = LineString(np.array(q["p"])[:, :2])
        if g.length > 6: deck.append(shapely.ops.substring(g, 1.5, g.length - 1.5).buffer(q["w"] / 2 + (4 if q["w"] > 5 else 1.2), cap_style="flat"))
    deck = merge(deck); low = [g.buffer(v / 2) for f, v, g in G if not f & (W.FOOT | W.TUNNEL | W.BRIDGE)]; road = road.difference(deck); paved = paved.difference(deck); lot = lot.difference(deck)
    if not deck.is_empty: road = merge([road] + [p for g in low for p in areas(g.intersection(deck), 4)])
    # what the survey does not have: new roads, and the other side of the river
    hard = merge([road, lot]); near = Beside(hard.buffer(3)); lane = Beside(merge([g.buffer(3) for g in [hard] + light] + [shape(r).buffer(1) for c, r in D.get("walk", [])])) if OWN else near; fresh, foot, seen = [], [], [0, 0]       # lane: a cart track may be concrete, or counted as a walk
    for f, v, g in G:
        if f & (W.TUNNEL | W.BRIDGE) or g.is_empty: continue
        if f & W.FOOT: foot.append((v, g)); continue
        rest = (lane if f & W.SERVICE else near).off(g); seen[0] += g.length; seen[1] += rest.length; fresh += [q.buffer(v / 2 if not f & W.SERVICE else max(v, 3) / 2) for q in shapely.get_parts(rest) if q.length > 18]
    if fresh: fresh = merge(fresh + ([road] if seen[1] > .5 * seen[0] else [])).buffer(3).buffer(-3) if seen[1] > .5 * seen[0] else merge(fresh); road = merge([road, fresh])
    hard = merge([road, lot, paved]); near = Beside(hard.buffer(1.5)); paved = merge([paved] + [q.buffer(v / 2) for v, g in foot for q in shapely.get_parts(near.off(g)) if q.length > 12])
    # squares and sports courts, which only the map has: from the ground picture, without what lies along roads and paths
    m = pic["paved"][::2, ::2] > .3 if pic["paved"].shape[0] > 2000 else pic["paved"] > .3; s = C / m.shape[0]; off = burn([merge([road, lot, paved]).buffer(1.5)] + [g.buffer(v / 2 + 3.4) for f, v, g in G], i, j, m.shape[0]); m = cv2.morphologyEx((m & ~off).astype("u1"), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    extra = [Polygon(np.column_stack([i * C + (c[:, 0, 0] + .5) * s, j * C + C - (c[:, 0, 1] + .5) * s])).buffer(.5).simplify(1.) for c in cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0] if len(c) > 12]; paved = merge([paved] + [g for g in extra if g.area > 80])
    tidy = lambda g, r=.12: g.buffer(r, join_style="mitre").buffer(-2 * r, join_style="mitre").buffer(r, join_style="mitre").simplify(.1)
    road = merge(areas(tidy(road), 6)); road = merge([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 1.5]) for p in areas(road)]); car = merge(areas(tidy(merge([road, lot.difference(road.buffer(.02))]), .2), 4)); paved = merge(areas(shapely.make_valid(tidy(paved.difference(car.buffer(.15, join_style="mitre")))).difference(shapely.make_valid(car)), 1.))
    return road, car, paved, G, seen, merge(light)
def cut(g, i, j, soft):
    """The outline as lines with the inside on the left, cut at the edge of the block: points in 1/32 m from its middle, and for each step whether it has a kerb."""
    out = []; b = box(i * C, j * C, i * C + C, j * C + C); shapely.prepare(b); ends = None
    if soft is not None and not soft.is_empty: q = shapely.get_coordinates(shapely.intersection(g.boundary, soft.boundary)); ends = (q, shapely.STRtree(shapely.points(q))) if len(q) else None      # where a kerb begins or stops
    for p in areas(g):
        p = shapely.geometry.polygon.orient(p)
        for r in (p.exterior, *p.interiors):
            c = np.array(r.coords)
            if b.contains(r): L = [c]
            else: q = shapely.line_merge(shapely.intersection(LineString(c), b), directed=True); L = [np.array(s.coords) for s in shapely.get_parts(q) if s.geom_type == "LineString"]
            for c in L:
                k = ends[1].query(LineString(c), predicate="dwithin", distance=.01) if ends else []
                if len(k): l = LineString(c); at = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; u = shapely.line_locate_point(l, shapely.points(ends[0][k])); u = u[np.abs(u[:, None] - at[None]).min(1) > .2]; o = np.argsort(np.r_[at, u], kind="stable"); c = np.vstack([c, shapely.get_coordinates(shapely.line_interpolate_point(l, u)).reshape(-1, 2)])[o]
                c = np.round((c - [i * C + HALF, j * C + HALF]) * 32).astype(int); c = c[np.r_[True, np.any(np.diff(c, axis=0) != 0, axis=1)]]
                if len(c) > 1: out.append(c)
    if not out: return out, []
    if soft is None: return out, [np.zeros(len(c), "u1") for c in out]
    mid = np.vstack([(c[:-1] + c[1:]) / 64 for c in out]) + [i * C + HALF, j * C + HALF]; shapely.prepare(soft); e = shapely.contains_xy(soft, *mid.T); at = np.cumsum([0] + [len(c) - 1 for c in out]); return out, [np.r_[e[a:z], False].astype("u1") for a, z in zip(at, at[1:])]
def burn(gs, i, j, n):
    z = np.zeros((n, n), "u1"); k = n / C
    for g in gs:
        for p in areas(g): cv2.fillPoly(z, [np.round(np.column_stack([(np.array(r.coords)[:, 0] - i * C) * k - .5, (j * C + C - np.array(r.coords)[:, 1]) * k - .5]) * 256).astype("i4") for r in (p.exterior, *p.interiors)], 1, shift=8)
    return z.astype(bool)
def sample(a, x, y): n = a.shape[0]; return a[np.clip(((C - np.asarray(y)) * n / C).astype(int), 0, n - 1), np.clip((np.asarray(x) * n / C).astype(int), 0, n - 1)]
def picture(pic, car, paved, i, j):
    """The ground picture with the surveyed outlines in place of the old ones, for the view from the air and beyond the reach of the sharp edges."""
    n, m = pic["car"].shape[0], 4096; up = lambda a: cv2.resize(a, (m, m), interpolation=cv2.INTER_LINEAR); c, p = burn([car], i, j, m), burn([paved], i, j, m); p &= ~c; g0 = up(pic["grass"]); left = ((up(pic["car"]) > 0) | (up(pic["paved"]) > 0)) & ~c & ~p; g = ((g0 > 0) | left & (g0 > -4.5)) & ~c & ~p; res = C / m
    def sdf(q): q = q.astype("u1"); d = np.minimum(cv2.distanceTransform(q, cv2.DIST_L2, 5), 5.3 / res) - np.minimum(cv2.distanceTransform(1 - q, cv2.DIST_L2, 5), 5.3 / res); return np.clip(128 + cv2.resize(d * res, (n, n), interpolation=cv2.INTER_AREA) * SD, 0, 255).astype("u1")
    return np.frombuffer(cv2.imencode(".webp", np.dstack([sdf(g), sdf(p), sdf(c)]), [cv2.IMWRITE_WEBP_QUALITY, 70 if n > 1024 else 62])[1].tobytes(), "u1")

# ---- lines moved to the middle of the surveyed road -----------------------------------------------------------------------
class Edge:
    """The edges of the roads of a block and a little beyond, to be hit by rays."""
    def __init__(self, road):
        self.road = road; shapely.prepare(road); S = [np.lib.stride_tricks.sliding_window_view(np.array(r.coords), (2, 2))[:, 0] for p in areas(road) for r in (p.exterior, *p.interiors)]; self.s = np.vstack(S) if S else np.zeros((0, 2, 2)); self.t = shapely.STRtree(shapely.linestrings(self.s)) if S else None
    def hit(self, p, d, far):
        """How far it is from the points p along the directions d to the next edge; NaN beyond `far`."""
        out = np.full(len(p), np.inf)
        if self.t is None or not len(p): return np.full(len(p), np.nan)
        a, b = self.t.query(shapely.linestrings(np.stack([p, p + d * np.reshape(far, (-1, 1))], 1))); s = self.s[b]; e = s[:, 1] - s[:, 0]; q = s[:, 0] - p[a]; r = d[a]; D = r[:, 0] * e[:, 1] - r[:, 1] * e[:, 0]; D[np.abs(D) < 1e-9] = np.nan; t = (q[:, 0] * e[:, 1] - q[:, 1] * e[:, 0]) / D; u = (q[:, 0] * r[:, 1] - q[:, 1] * r[:, 0]) / D; ok = (t > 0) & (u >= -1e-6) & (u <= 1 + 1e-6); np.minimum.at(out, a[ok], t[ok]); out[out > far] = np.nan; return out
def dense(c, step=3.):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(c[:, :2], axis=0).T))]; u = np.linspace(0, s[-1], max(2, int(np.ceil(s[-1] / step)) + 1)); u = np.unique(np.r_[u, s]) if len(c) < 400 else u; u = u[np.r_[True, np.diff(u) > 1e-3]]; q = np.column_stack([np.interp(u, s, c[:, k]) for k in range(c.shape[1])]); a = np.column_stack([np.interp(np.clip(u + 1.5, 0, s[-1]), s, c[:, k]) - np.interp(np.clip(u - 1.5, 0, s[-1]), s, c[:, k]) for k in (0, 1)]); a /= np.maximum(np.hypot(*a.T), 1e-9)[:, None]; return q, np.column_stack([-a[:, 1], a[:, 0]]), u
def measure(E, q, n, w):
    """Shift to the left that puts each point in the middle of the road, and the width there. NaN where the road is not a plain strip of about the right width, as at junctions."""
    far = w / 2 + 6; l, r = E.hit(q, n, far), E.hit(q, -n, far); v = l + r; bad = ~((v > .55 * w) & (v < 1.75 * w + 1) & (v < w + 8)); l[bad] = np.nan; return (l - r) / 2, np.where(bad, np.nan, v)
def settle(u, s, v, w):
    """The shift along a line, smoothed over about 25 m and carried across the gaps, and the middle width. Nothing where less than a fifth of the line could be measured."""
    ok = np.isfinite(s)
    if ok.sum() < 3 or ok.mean() < .2: return np.zeros(len(u)), None
    m = np.median(s[ok]); s = np.where(ok, np.clip(s, m - 1.8, m + 1.8), 0); K = np.exp(-.5 * ((u[:, None] - u[None]) / 11.) ** 2) * ok + 1e-9 * np.exp(-np.abs(u[:, None] - u[None]) / 60.) * ok; K /= K.sum(1, keepdims=True); return np.clip(K @ s, -3.5, 3.5), float(np.median(v[ok]))
def bend(q, u):
    """Corners of the mapped line rounded to bends: at most 0.6 m off, and the ends stay."""
    d = ni.gaussian_filter1d(q[:, :2], 2., axis=0, mode="nearest") - q[:, :2]; l = np.hypot(*d.T); q = q.copy(); q[:, :2] += d * (np.minimum(1, .6 / np.maximum(l, 1e-6)) * np.clip(np.minimum(u, u[-1] - u) / 9, 0, 1))[:, None]; return q
class Shoulders:
    """The paved shoulders the state has on record. Feet become metres."""
    def __init__(self):
        L = [(p, (q["SHOULDER_WD_LT"] or 0) * .3048, (q["SHOULDER_WD_RT"] or 0) * .3048) for q, P in pickle.loads((FETCHED / "records.pickle").read_bytes())["roads"] for p in P if len(p) > 1]; self.g = [LineString(p) for p, _, _ in L]; self.w = np.array([w[1:] for w in L]); self.t = shapely.STRtree(self.g)
    def at(self, q, n, one):
        """Width of the shoulders on both sides together, and how far the lanes lie to the left of the middle because of them."""
        k = np.unique(np.linspace(0, len(q) - 1, 7).astype(int)[1:-1]); out = []
        for p, m in zip(q[k, :2], n[k]):
            best = None
            for c in self.t.query(shapely.Point(p).buffer(9)):
                g = self.g[c]; s = g.project(shapely.Point(p)); a, b = [np.array(g.interpolate(v).coords[0]) for v in (max(s - 3, 0), min(s + 3, g.length))]; d = (b - a) / max(np.hypot(*(b - a)), 1e-6); e = g.distance(shapely.Point(p))
                if abs(d @ m) < .35 and (best is None or e < best[0]): best = e, c
            if best: out.append(self.w[best[1]])
        if len(out) < 2: return 0., 0.
        l, r = np.median(out, 0)
        return (l + r, (r - l) / 2) if one else (2 * r if not l else l + r, 0.)
SIDE = None
def side(q, n, one):
    global SIDE
    if SIDE is None: SIDE = Shoulders()
    return SIDE.at(q, n, one)
def paint(A, E, i, j):
    """The painted lines and crosswalks of a block, and the lines a rider follows, on the surveyed road."""
    o = np.array([i * C + HALF, j * C + HALF]); P = join(A["mp"]).reshape(2, -1); L = len(A["mn"]); K = A["mk"].reshape(3, L); at, out, n = 0, [], [0, 0, 0.]
    for l in range(L):
        c = np.cumsum(P[:, at:at + A["mn"][l]].T.astype(int), axis=0) / 16 + o; at += int(A["mn"][l]); k, lanes, w = int(K[0, l]), int(K[1, l]), K[2, l] / 8
        if k & 16:
            d = c[-1] - c[0]; r = np.hypot(*d); d /= max(r, 1e-6); g = LineString([c[0] - d * 5, c[-1] + d * 5]).intersection(E.road.buffer(.05)); q = [s for s in shapely.get_parts(g) if s.geom_type == "LineString" and s.length > 2.4 and s.intersection(LineString(c).buffer(.5)).length > 1.2]
            if q and sum(s.length for s in q) < 45: n[0] += 1; out += [(k, 1, w, np.array(shapely.ops.substring(s, .25, s.length - .25).coords)[[0, -1]]) for s in q]
            else: out.append((k, 1, w, c))
            continue
        if k & 2 or w < 4: out.append((k, lanes, w, c)); continue
        q, nn, u = dense(c); s, v = settle(u, *measure(E, q, nn, w), w)
        if v is None: out.append((k, lanes, w, c)); continue
        n[1] += 1; n[2] += np.abs(s).mean(); both, left = side(q, nn, k & 1); s = s + left; free = v - both
        if both > .9 and not k & 32 and free > 2.6 * lanes: k |= 8; v = min(v, max(free, 2.9 * lanes), 3.8 * lanes); w = min(w, v); n.append(1)
        q = bend(q + nn * s[:, None], u); q = np.array(LineString(q).simplify(.06).coords); out.append((k, lanes, min(v, w + 2) if k & 32 else min(v, max(w, lanes * 3.7 + .4)), q))
    P = np.vstack([np.diff(np.clip(np.round((q[3] - o) * 16), -16000, 16000), axis=0, prepend=[[0, 0]]) for q in out]).astype("<i2"); A["mp"] = split(P.T.copy()); A["mn"] = np.array([len(q[3]) for q in out]).astype("<u2"); A["mk"] = np.array([[q[0], q[1], np.clip(round(q[2] * 8), 8, 255)] for q in out]).astype("u1").T.copy(); return dict(crosswalks=n[0], lines=n[1], shift=round(float(n[2]) / max(n[1], 1), 2), shoulders=len(n) - 3)
def aside(p, g, room):
    """Points that stand in the area g or closer to it than `room`, moved out of it. Returns the points and which of them moved."""
    if g.is_empty or not len(p): return p, np.zeros(len(p), bool)
    b = g.boundary; q = shapely.points(p); d = shapely.distance(b, q); inside = shapely.contains(g, q); hit = inside | (d < room); r = p.copy()
    for k in np.nonzero(hit)[0]:
        e = np.array(shapely.ops.nearest_points(b, q[k])[0].coords[0]); v = (e - p[k]) * (1 if inside[k] else -1); l = np.hypot(*v)
        if l > 1e-3: r[k] = e + v / l * (room + .05)
        if g.contains(shapely.Point(r[k])): r[k] = p[k]; hit[k] = False
    return r, hit
def hash2(a, b):
    m = lambda x, y: (np.asarray(x, "i8") * y) & 0xffffffff; h = m(a, 374761393) + m(b, 668265263) & 0xffffffff; h = m(h ^ h >> 13, 1274126177); return ((h ^ h >> 16) & 0xffffffff) / 4294967296
def dense_wood(t): n = ni.convolve((t > 0).astype(int), np.ones((3, 3), int), mode="nearest"); return n > 4
def trees(A, car, paved, i, j):
    """Trees out of roads and drives: each looks for a free spot in its own square of 6.25 m, first off the pavement too, and one without any is left out. The page scatters the trees of a wood by itself, so there only leaving out helps."""
    t = A["t"].reshape(T, T).copy(); r, c = np.nonzero(t); wood = dense_wood(t); z = np.full((T, T), -1); z[(t > 0) & ~wood] = A["ts"][:int(((t > 0) & ~wood).sum())]; s = z[r, c]; fx = np.where(s < 0, hash2(i * 8191 + c, j * 131071 + r), ((s & 7) + .5) / 8); fy = np.where(s < 0, hash2(r + 77, c + i), ((s >> 3) + .5) / 8); size = C / T
    x, y = i * C + (c + fx) * size, j * C + C - (r + fy) * size; near = car.buffer(.7); shapely.prepare(near); walk = paved.buffer(.35); shapely.prepare(walk); bad = shapely.contains_xy(near, x, y); gone = moved = 0; spot = {(a, b): int(min(7, f * 8)) + 8 * int(min(7, g * 8)) for a, b, f, g in zip(r, c, fx, fy)}; q = np.arange(64)
    for a, b, k in zip(r[bad], c[bad], np.nonzero(bad)[0]):
        X, Y = i * C + (b + ((q & 7) + .5) / 8) * size, j * C + C - (a + ((q >> 3) + .5) / 8) * size; ok = ~shapely.contains_xy(near, X, Y); best = ok & ~shapely.contains_xy(walk, X, Y); ok = best if best.any() else ok
        if ok.any() and not wood[a, b]: d = np.where(ok, np.hypot(X - x[k], Y - y[k]), 99); spot[a, b] = int(d.argmin()); moved += 1
        else: t[a, b] = 0; gone += 1
    r, c = np.nonzero(t); wood = dense_wood(t); A["t"] = t; A["ts"] = np.array([spot[a, b] for a, b in zip(r, c) if not wood[a, b]], "u1"); return dict(moved=moved, gone=gone)
def write(A, M):
    h, blob = {}, b""
    for k, a in A.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    q = json.dumps(dict(arrays=h, meta=M), separators=(",", ":")).encode(); q += b" " * (-(len(q) + 4) % 8); return gzip.compress(np.uint32(len(q)).tobytes() + q + blob, 9, mtime=0)
def made(i, j): return {n: shapely.from_wkb(g) for n, g in pickle.loads((MADE / f"{i}_{j}.pkl").read_bytes()).items()}
def tile_of(k):
    """The outlines of a block with their kerbs, as the page reads them: along the District's own kerb lines, elsewhere along the edges that kerbs.py found to have one; none where a drive meets the road."""
    i, j = map(int, k.split("_")); g = made(i, j); D = pickle.loads((FETCHED / f"{k}.pkl").read_bytes()); f = FETCHED / f"{k}.kerbs"; K = [LineString(p) for _, r in D.get("kerb", []) for p in r] + ([LineString(p) for p in pickle.loads(f.read_bytes())] if f.exists() else []); soft = merge(K).buffer(.8).intersection(g["car" if OWN else "road"].boundary.buffer(.25)).difference(Polygon() if OWN else g["light"].buffer(.4)) if K else Polygon()
    a, ka = cut(g["car"], i, j, soft); b, kb = cut(g["paved"], i, j, None); L = a + b; Z = dict(p=split(np.vstack([np.diff(c, axis=0, prepend=[[0, 0]]) if n == 0 else np.vstack([c[:1] - L[n - 1][-1:], np.diff(c, axis=0)]) for n, c in enumerate(L)]).astype("<i2").T.copy()) if L else np.zeros((2, 0), "u1"), n=np.array([len(c) for c in L]).astype("<u2"), k=np.array([0] * len(a) + [1] * len(b), "u1"), e=np.packbits(np.concatenate(ka + kb)) if L else np.zeros(0, "u1"))
    z = write(Z, dict(cell=[i, j])); (MADE / f"{k}.bin.gz").write_bytes(z); return dict(kb=round(len(z) / 1e3, 1), steps=sum(len(c) - 1 for c in L))
def build(q):
    k, step = q
    try: return k, dict(build=one, tiles=tile_of)[step](k)
    except Exception as e: import traceback; return k, "FAILED " + traceback.format_exc()[-700:]
def one(k):
    cv2.setNumThreads(1); i, j = map(int, k.split("_")); D = pickle.loads((FETCHED / f"{k}.pkl").read_bytes()); A, M = unpack((LIVE / f"{k}-{source()[k]}.bin.gz").read_bytes()); A = dict(A); g = (cv2.imdecode(A["g"], cv2.IMREAD_COLOR).astype("f4") - 128) / SD; pic = dict(D=A, grass=g[..., 0], paved=g[..., 1], car=g[..., 2])
    road, car, paved, G, seen, light = outlines(k, D, M, pic); (MADE / f"{k}.pkl").write_bytes(pickle.dumps({n: shapely.to_wkb(g) for n, g in dict(road=road, car=car, paved=paved, light=light).items()})); E = Edge(road); S = dict(lines_only=round(seen[1] / max(seen[0], 1), 2))
    if "mp" in A: S |= paint(A, E, i, j)
    A["g"] = picture(pic, car, paved, i, j); S |= trees(A, car, paved, i, j); o = np.array([i * C + HALF, j * C + HALF])
    for q, room in (("l", .6), ("s", .7)):
        if q in A: p = join(A[q]).reshape(2, -1).T / 8 + o; p, hit = aside(p, road, room); A[q] = split(np.round((p - o) * 8).astype("<i2").T.copy()); S["lamps" if q == "l" else "signals"] = int(hit.sum())
    (PACK / f"{k}.bin.gz").write_bytes(write(A, M)); return S

# ---- the lines of the cars ---------------------------------------------------------------------------------------------------
class Net:
    """All surveyed roads, block by block."""
    def __init__(self): self.e = {}
    def at(self, k):
        if k not in self.e: f = MADE / f"{k[0]}_{k[1]}.pkl"; self.e[k] = Edge(made(*k)["road"]) if f.exists() else None
        return self.e[k]
    def move(self, c, w, one=0):
        q, n, u = dense(c); s, v = np.full(len(q), np.nan), np.full(len(q), np.nan); K = np.floor(q[:, :2] / C).astype(int)
        for k in {tuple(a) for a in K}:
            if (E := self.at(k)): m = (K == k).all(1); s[m], v[m] = measure(E, q[m, :2], n[m], w)
        out = np.zeros(len(u))
        for a in range(0, len(u), 300):       # long routes in lots that overlap
            lo, hi = max(0, a - 30), min(len(u), a + 330); out[a:a + 300] = settle(u[lo:hi], s[lo:hi], v[lo:hi], w)[0][a - lo:a - lo + 300]
        for a in range(0, len(u), 40): out[a:a + 40] += side(q[a:a + 40], n[a:a + 40], one)[1] if one else 0
        if len(u) > 300: out = ni.gaussian_filter1d(out, 2)
        r = q.copy(); r[:, :2] += n * out[:, None]; return bend(r, u), np.abs(out).mean()
def spaced(r, near):
    """A line without two points closer than `near`: a car turns from point to point, so a corner between two close points would swing it round in one frame."""
    while len(r) > 2:
        l = np.hypot(*np.diff(r[:, :2], axis=0).T); k = int(l.argmin())
        if l[k] >= near: break
        r = np.delete(r, 1, 0) if k == 0 else np.delete(r, k, 0) if k == len(r) - 2 else np.vstack([r[:k], (r[k] + r[k + 1])[None] / 2, r[k + 2:]])
    return r
def lines(only=None):
    N = Net(); keep = {tuple(map(int, f.name.split(".")[0].split("_"))) for f in (RAW / "ways").glob("*.bin.gz")}; t = time.time(); L, m = [], []
    for i, j in sorted(keep) if only != "main" else []:
        for f, w, p in tile(i, j):
            if not f & (W.FOOT | W.TUNNEL | W.BRIDGE | W.SERVICE) and len(p) > 1 and np.hypot(*np.diff(p, axis=0).T).sum() > 9: p, d = N.move(p, w, f & W.ONE); p = spaced(np.array(LineString(p).simplify(.08).coords), 2.5); m.append(d)
            L.append((f, w, p))
        N.e = {k: v for k, v in N.e.items() if k[0] // 4 >= i}
    if only != "main": W.write(L, OUT / "ways", keep); print(len(m), "streets moved by", round(float(np.mean(m)), 2), "m on average;", round(time.time() - t), "s", flush=True)
    A, M = unpack((RAW / "ways" / "roads.gz").read_bytes()); P = np.cumsum; x = join(A["p"], "<i4").reshape(3, -1).T; o, out = 0, []; N = Net(); m = []
    for n, w, f in zip(A["n"].tolist(), A["w"], A["k"].tolist()): p, d = N.move(P(x[o:o + n], axis=0) / [4, 4, 32], w / 10, f & W.ONE); o += n; m.append(d); out.append(p)
    thin = []
    for q in out:
        g = [0]
        for i in range(1, len(q) - 1):
            a, b = q[g[-1]], q[i + 1]; s = np.linalg.norm(b - a); mid = q[g[-1] + 1:i + 1]; f = np.linalg.norm(mid[:, :2] - a[:2], axis=1)[:, None] / max(np.linalg.norm(b[:2] - a[:2]), 1e-6); e = (np.abs(mid - (a + (b - a) * f)) / [.2, .2, .05]).max()
            if e > 1 or s > 120: g.append(i)
        thin.append(spaced(q[g + [len(q) - 1]], 4.))
    I = [np.round(q * [4, 4, 32]).astype("i4") for q in thin]; d = np.vstack([np.diff(q, axis=0, prepend=[[0, 0, 0]]) for q in I]).astype("<i4"); B = dict(A); B["p"] = split(d.T.copy()); B["n"] = np.array([len(q) for q in I]).astype("<u2"); z = write(B, M); (OUT / "roads.bin.gz").write_bytes(z); print(len(out), "main roads moved by", round(float(np.mean(m)), 2), "m;", len(d), "points,", len(z) // 1000, "kB", round(time.time() - t), "s")
def publish(dry=False):
    from publish import API, call
    hash8 = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()[:8]
    I = json.loads((OUT / "index.json").read_text()); old = I["cells"]; new = {k: hash8(PACK / f"{k}.bin.gz") for k in old if (MADE / f"{k}.bin.gz").exists()}; edge = {k: hash8(MADE / f"{k}.bin.gz") for k in new}; have = I.get("edges", {})
    todo = [(f"{STORE}/{k}-{h}.bin.gz", PACK / f"{k}.bin.gz") for k, h in new.items() if old[k] != h] + [(f"{STORE}/edges/{k}-{h}.bin.gz", MADE / f"{k}.bin.gz") for k, h in edge.items() if have.get(k) != h]; print(len(new), "blocks;", len(todo), "files to send,", round(sum(p.stat().st_size for _, p in todo) / 1e6, 1), "MB", flush=True)
    if dry: return
    t0 = time.time()
    with ThreadPoolExecutor(4) as p:       # the API takes 1,200 requests in five minutes
        for n, _ in enumerate(p.map(lambda q: (call(f"{API}/{q[0]}", q[1].read_bytes(), "PUT", True), time.sleep(.9)), todo)):
            if n % 100 == 99: print(n + 1, f"{time.time() - t0:.0f}s", flush=True)
    S = [todo[n] for n in np.random.default_rng(1).permutation(len(todo))[:16]]; bad = [n for n, p in S if call(PUBLIC + n) != p.read_bytes()]
    if bad: raise SystemExit(f"differ after sending: {bad}")
    I["cells"], I["edges"] = old | new, have | edge; I["tag"] = hashlib.sha256(b"".join(hash8(OUT / n).encode() for n in ("wide.bin.gz", "sat.webp", "homes.bin.gz", "roads.bin.gz", "streets.bin.gz", "landmarks.json") if (OUT / n).exists())).hexdigest()[:8]
    (OUT / "index.json").write_text(json.dumps(I, ensure_ascii=False, separators=(",", ":"))); print("sent and checked", len(S), "of", len(todo))
def counted(k):
    """Trees and lamps in the road before and after, the size of the files, and the kilometres of road edge and kerb in one block."""
    i, j = map(int, k.split("_")); g = made(i, j); road = g["road"]; shapely.prepare(road); o = np.array([i * C + HALF, j * C + HALF]); new, old = PACK / f"{k}.bin.gz", LIVE / f"{k}-{source()[k]}.bin.gz"; S = []
    for f in (old, new):
        A, _ = unpack(f.read_bytes()); t = A["t"].reshape(T, T) if "t" in A else np.zeros((T, T), "u1"); w = dense_wood(t); y, x = np.nonzero(t); z = np.full((T, T), -1); z[(t > 0) & ~w] = A.get("ts", []); s = z[y, x]
        fx, fy = np.where(s < 0, hash2(i * 8191 + x, j * 131071 + y), ((s & 7) + .5) / 8), np.where(s < 0, hash2(y + 77, x + i), ((s >> 3) + .5) / 8); p = join(A["l"]).reshape(2, -1).T / 8 + o if "l" in A else np.zeros((0, 2))
        S += [len(x), shapely.contains_xy(road, i * C + (x + fx) * C / T, j * C + C - (y + fy) * C / T).sum(), len(p), shapely.contains_xy(road, *p.T).sum(), f.stat().st_size]
    D, _ = unpack((MADE / f"{k}.bin.gz").read_bytes()); P = np.cumsum(join(D["p"]).reshape(2, -1).astype(int), axis=1).T / 32; L = np.r_[np.hypot(*np.diff(P, axis=0).T), 0] if len(P) else np.zeros(0); L[np.cumsum(D["n"].astype(int)) - 1] = 0
    edge = road.boundary.intersection(box(i * C + .2, j * C + .2, i * C + C - .2, j * C + C - .2)).intersection(g["car"].boundary.buffer(.3)); return S + [(MADE / f"{k}.bin.gz").stat().st_size, edge.length, (L * np.unpackbits(D["e"])[:len(P)]).sum()]
def report():
    """results/edges.json: the counts quoted in RESULTS.md."""
    with Pool() as p: R = np.array(p.map(counted, sorted(source()), chunksize=8)); t = R.sum(0)
    B = json.loads((WORK / "edges-stats.json").read_text()); q = lambda n: sum(s.get(n, 0) for s in B.values()); A = json.loads((OUT / "index.json").read_text())
    Z = dict(blocks=len(R), trees=int(t[5]), trees_before=int(t[0]), trees_in_a_road=int(t[6]), trees_in_a_road_before=int(t[1]), lamps=int(t[7]), lamps_in_a_road=int(t[8]), lamps_in_a_road_before=int(t[3]), blocks_mb=round(t[9] / 1e6, 1), blocks_mb_before=round(t[4] / 1e6, 1), block_kb_median=round(np.median(R[:, 9]) / 1e3), block_kb_largest=round(R[:, 9].max() / 1e3), outlines_mb=round(t[10] / 1e6, 1), outline_kb_median=round(np.median(R[:, 10]) / 1e3), outline_kb_largest=round(R[:, 10].max() / 1e3), road_edge_km=round(t[11] / 1e3), kerb_km=round(t[12] / 1e3), lines_with_a_shoulder=int(q("shoulders")), blocks_with_outlines_on_the_page=len(A.get("edges", {})))
    (ROOT / "results" / "edges.json").write_text(json.dumps(Z, indent=1) + "\n"); print(Z)
def main(cmd, *a):
    for d in (LIVE, FETCHED, MADE): d.mkdir(parents=True, exist_ok=True)
    src = source(); t = time.time()
    if not (RAW / "ways").exists():        # the lines as they were before this step
        import shutil; shutil.copytree(OUT / "ways", RAW / "ways"); shutil.copy(OUT / "roads.bin.gz", RAW / "ways" / "roads.gz")
    if cmd == "fetch":
        if not (FETCHED / "records.pickle").exists(): records()
        with ThreadPoolExecutor(6) as p:
            for n, _ in enumerate(p.map(fetch, blocks(a))):
                if n % 100 == 99: print(n + 1, f"{time.time() - t:.0f}s", flush=True)
        print("fetched", len(blocks(a)), f"{time.time() - t:.0f}s")
    elif cmd in ("build", "tiles"):
        B = blocks(a); S = {}; bad = 0
        with Pool(4) as p:
            for n, (k, r) in enumerate(p.imap_unordered(build, [(k, cmd) for k in B])):
                if isinstance(r, str): bad += 1; print(k, r, flush=True); continue
                S[k] = r
                if len(B) < 12 or n % 100 == 99: print(n + 1, f"{time.time() - t:.0f}s", k, r, flush=True)
        f = WORK / "edges-stats.json"; old = json.loads(f.read_text()) if f.exists() else {}; f.write_text(json.dumps(old | {k: old.get(k, {}) | v for k, v in S.items()})); q = lambda n: sum(s.get(n, 0) for s in S.values()); print(len(S), "blocks,", bad, "failed;", {n: round(q(n), 1) for n in ("kb", "steps", "crosswalks", "lines", "shoulders", "moved", "gone", "lamps", "signals")}, f"{time.time() - t:.0f}s"); raise SystemExit(bad > 0)
    elif cmd == "lines": lines(*a)
    elif cmd == "publish": publish("dry" in a)
    elif cmd == "report": report()
if __name__ == "__main__": main(*sys.argv[1:])
