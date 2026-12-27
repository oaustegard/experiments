"""Surveyed edges of the streets of Ann Arbor, with their kerbs, for moco/pipeline/edges.py. Run with AREA=annarbor.

  python3 streets.py fetch             raw/pavement.pkl: the city's lines along the edges of its pavement; raw/paving.pkl, when city.py has not fetched it: what is paved on the lots, 2023
  python3 streets.py roads             work/streets.pkl: the streets as areas between those lines, and the lines that are kerbs
  python3 streets.py survey [I,J ...]  raw/edges/I_J.pkl: the streets, car parks, drives and walks of each block, in the form that edges.py reads
  python3 streets.py kerbs [I,J ...]   raw/edges/I_J.kerbs: kerbs along streets that the city has not drawn, by OpenStreetMap; after edges.py build

The order: streets fetch, roads; edges fetch; streets survey; edges build; streets kerbs; edges tiles, lines, publish, report.

The city's lines run round its blocks and traffic islands and do not say which side is the street. A street is made from them by looking to both sides from its middle line in
OpenStreetMap, every 2.5 m, for the next line. Where streets meet, or one ends, the view all round from that spot adds the rounded corners. A street that is closed for works is
not in OpenStreetMap: it is found as a gap between the lines, outside all lots, that is grey in the photo. The lines pass drives without a break, so a kerb is taken away where paving meets
the street over less than 16 m and where OpenStreetMap has a service road coming in."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
import edges as E
from edges import *
AERIALS = "https://a2maps.a2gov.org/a2arcgis/rest/services/CachedAerials/"; PAVEMENT = AERIALS + "2026Roads/MapServer/9"
# What the numbers of the city's lines stand for was read off the photo, 25 places in all; the service does not say.
LATER, BRIDGE, OPEN, MINOR, CURBED = 200, 201, 202, 203, 204       # added since about 2000, nearly all with a kerb; edge of a bridge; paved without a kerb; alleys, drives and gravel; with a kerb
KERBED = {LATER, CURBED}
def shot(k):
    """The city's photo of a block from 2026, half a metre to the pixel."""
    f = RAW / "photo" / f"{k}.jpg"; i, j = map(int, k.split("_")); x, y = i * C + ORIGIN[0], j * C + ORIGIN[1]
    if f.exists(): return
    q = dict(bbox=f"{x},{y},{x + C},{y + C}", bboxSR=EPSG, imageSR=EPSG, size="2000,2000", format="jpg", f="image")
    for n in range(5):
        try: d = urllib.request.urlopen(urllib.request.Request(AERIALS + "2026Color/MapServer/export?" + urllib.parse.urlencode(q), headers={"User-Agent": "geodata-fetch/1.0"}), timeout=120).read(); assert cv2.imdecode(np.frombuffer(d, "u1"), 1).shape == (2000, 2000, 3); break
        except Exception:
            if n == 4: raise
            time.sleep(3 * 2 ** n)
    f.write_bytes(d)
def fetch():
    t = time.time(); f = RAW / "pavement.pkl"; out, off = [], 0
    while True:
        d = E.get(PAVEMENT + "/query", dict(where="1=1", outFields="KFEAT,SOURCE", outSR=EPSG, geometryPrecision=3, orderByFields="OBJECTID", resultOffset=off, resultRecordCount=1000, f="json")); q = d["features"]; off += len(q)
        out += [(a["attributes"]["KFEAT"], a["attributes"]["SOURCE"], np.array(p)[:, :2] - ORIGIN) for a in q for p in (a.get("geometry") or {}).get("paths", []) if len(p) > 1]
        if not q or len(q) < 1000 and not d.get("exceededTransferLimit"): break
    f.write_bytes(pickle.dumps(out)); print(off, "lines of pavement,", len(out), "pieces", f"{time.time() - t:.0f}s", flush=True)
    if not (RAW / "lots.pkl").exists() or not (RAW / "paving.pkl").exists(): import city; city.fetch(); print("lots and their paving", f"{time.time() - t:.0f}s")
    (RAW / "photo").mkdir(exist_ok=True)
    with ThreadPoolExecutor(6) as p: list(p.map(shot, source()))
    print("photos", f"{time.time() - t:.0f}s"); FETCHED.mkdir(parents=True, exist_ok=True); (FETCHED / "records.pickle").write_bytes(pickle.dumps(dict(roads=[], inlets=[], code=[])))       # no list of shoulders was found for the city

# ---- the photo ------------------------------------------------------------------------------------------------------------
SHOTS = {}
def tone(g):
    """How bright an area is in the photo and how much redder than blue, its darker half left out: that is shade. None when it is too small."""
    if g.is_empty: return None
    v = pixels(g)[1]
    if len(v) < 8: return None
    l = v.mean(1); v = np.median(v[l >= np.median(l)], 0); return float(v.mean()), float(v[2] - v[0])
def pixels(g, most=3000):
    """The places inside an area, half a metre apart or more, and the photo's colours there: blue, green, red."""
    x0, y0, x1, y1 = g.bounds; s = max(.5, np.sqrt((x1 - x0) * (y1 - y0) / most)); X, Y = np.meshgrid(np.arange(x0, x1, s) + s / 2, np.arange(y0, y1, s) + s / 2); m = shapely.contains_xy(g, X, Y); x, y = X[m], Y[m]; v, w = [], []
    for i, j in {(int(a), int(b)) for a, b in zip(x // C, y // C)}:
        f = RAW / "photo" / f"{i}_{j}.jpg"
        if (i, j) not in SHOTS:
            if len(SHOTS) > 9: SHOTS.clear()
            SHOTS[i, j] = cv2.imread(str(f)) if f.exists() else None
        if SHOTS[i, j] is not None: q = (x // C == i) & (y // C == j); v.append(sample(SHOTS[i, j], x[q] - i * C, y[q] - j * C)); w.append(np.column_stack([x[q], y[q]]))
    return (np.vstack(w), np.vstack(v).astype("f4")) if v else (np.zeros((0, 2)), np.zeros((0, 3)))
def pale(g):
    """Above 0 for concrete, below for asphalt: the line between 1279 streets and 2291 walks in a quarter of the blocks, in brightness and tint."""
    t = tone(g); return None if t is None else t[0] + 5.5 * t[1] - 253

def verge(q, road):
    """A wide apron without what is grass in the photo, as where a car park runs along the street. It is looked at metre by metre along the kerb: grass is darker than paving, and greener."""
    e = shapely.line_merge(shapely.intersection(road.boundary, q.buffer(.4))); e = max(shapely.get_parts(e), key=lambda g: g.length, default=None)
    if e is None or e.length < 9: return [q]
    p, v = pixels(q, 1e5); s = shapely.line_locate_point(e, shapely.points(p)).astype(int); l = v.mean(1) - 4 * (2 * v[:, 1] - v[:, 0] - v[:, 2]); n = int(np.ceil(e.length)); m = np.array([np.median(l[s == i]) if (s == i).any() else np.nan for i in range(n)]); m = np.array([np.nanmedian(np.r_[m[max(i - 2, 0):i + 3], 1e3 if np.isnan(m[max(i - 2, 0):i + 3]).all() else np.nan]) for i in range(n)]); on = m > 100
    if on.all(): return [q]
    c = np.nonzero(np.diff(np.r_[False, on, False].astype(int)))[0].reshape(-1, 2); return [g for a, z in c if z - a > 2 for g in areas(q.intersection(shapely.ops.substring(e, a, min(z, e.length)).buffer(15.5, cap_style="flat"))) if g.area > 1]
def worn(g):
    """Large areas of asphalt so old that they are as pale as concrete (area.py)."""
    return g.area > 900 and any(np.hypot(*(np.array(g.representative_point().coords[0]) - q[:2])) < q[2] for q in area.ASPHALT)

# ---- the streets -----------------------------------------------------------------------------------------------------------
STEP, FAR, RAYS, ROOM = 2.5, 8., 240, 20.
def line(p): return LineString(p)
def together(G):
    """The union, on a grid that gets coarser when the outlines are too much for it."""
    for g in (.01, .023, .051):
        try: return shapely.union_all(G, grid_size=g)
        except shapely.errors.GEOSException: pass
    return shapely.union_all([g.buffer(.02) for g in G])
class Lines(Edge):
    """The city's lines, to be hit by rays as the edges of a road are."""
    def __init__(self, L): self.s = np.vstack([np.lib.stride_tricks.sliding_window_view(p, (2, 2))[:, 0] for p in L]); self.t = shapely.STRtree(shapely.linestrings(self.s))
def rings(L, most=1500):
    """Lines that close on themselves around something small: traffic islands, and the green in the middle of a turning circle."""
    return [i for i, p in enumerate(L) if len(p) > 3 and np.hypot(*(p[0] - p[-1])) < .3 and Polygon(p).buffer(0).area < most]
def mend(L):
    """The lines, with their loose ends joined where two lie less than 6 m apart."""
    E = np.array([(*p[e], i) for i, (_, _, p) in enumerate(L) if np.hypot(*(p[0] - p[-1])) > .3 for e in (0, -1)]); d = np.hypot(E[:, None, 0] - E[None, :, 0], E[:, None, 1] - E[None, :, 1]); np.fill_diagonal(d, np.inf); n = d.argmin(1); k = np.arange(len(E))
    return L + [(CURBED if {L[int(E[q, 2])][0] for q in (a, b)} <= KERBED else OPEN, "", E[[a, b], :2].copy()) for a, b in zip(k, n) if a < b and n[b] == a and .05 < d[a, b] < 6]
def even(s, u, w):
    """The distance to one edge along a street: single odd hits dropped, gaps bridged. None when less than a fifth of it was seen."""
    s = np.where((s > .8) & (s < max(.9 * w + 2, w / 2 + 5)), s, np.nan); ok = np.isfinite(s)
    if ok.sum() < 2 or ok.mean() < .2: return None, ok.mean()
    k = np.nonzero(ok)[0]; v = s[k]; v = np.array([np.median(v[max(0, i - 2):i + 3]) if abs(v[i] - np.median(v[max(0, i - 2):i + 3])) > .6 else v[i] for i in range(len(v))]); r = np.interp(u, u[k], v); m = np.median(v)
    a, b = np.searchsorted(k, np.arange(len(u))), None; lo, hi = u[k[np.clip(a - 1, 0, len(k) - 1)]], u[k[np.clip(a, 0, len(k) - 1)]]; far = ~ok & (np.minimum(np.abs(u - lo), np.abs(hi - u)) > 25); return np.where(far, m, r), ok.mean()
def strip(q, n, l, r):
    a, b = q + n * l[:, None], q - n * r[:, None]; P = shapely.polygons(np.stack([a[:-1], a[1:], b[1:], b[:-1]], 1)); return shapely.union_all(shapely.make_valid(P), grid_size=.005)
def street(q):
    f, w, p = q; c, n, u = dense(p, STEP); far = w / 2 + FAR; l, a = even(LINES.hit(c, n, far), u, w); r, b = even(LINES.hit(c, -n, far), u, w); need = .6 if f & W.SERVICE else .2
    if max(a, b) < need or (f & W.SERVICE and min(a, b) < need) or l is None and r is None: return None, a, b
    l = np.full(len(u), w / 2) if l is None else l; r = np.full(len(u), w / 2) if r is None else r; return strip(c[:, :2], n, l, r), a, b
def around(p):
    """What can be seen from a spot in the road, up to the lines."""
    t = np.arange(RAYS) * 2 * np.pi / RAYS; d = np.column_stack([np.cos(t), np.sin(t)]); h = LINES.hit(np.repeat(np.asarray(p, float)[None], RAYS, 0), d, ROOM); e = p + d * h[:, None]; k = np.isfinite(h) & np.isfinite(np.roll(h, -1)); T = np.stack([np.repeat(np.asarray(p, float)[None], RAYS, 0), e, np.roll(e, -1, 0)], 1)[k]
    return shapely.union_all(shapely.make_valid(shapely.polygons(T)), grid_size=.005) if len(T) else Polygon()
LINES = None
def nodes(G):
    """Where streets meet, cross or end."""
    P = [c for g in G for c in (g.coords[0], g.coords[-1])]; t = shapely.STRtree(G); a, b = t.query(G, predicate="intersects"); m = a < b; x = shapely.intersection(np.array(G)[a[m]], np.array(G)[b[m]]); P += [tuple(c) for c in shapely.get_coordinates(x[shapely.get_type_id(x) == 0])]; P += [tuple(c) for c in shapely.get_coordinates(x[shapely.get_type_id(x) == 4])]
    P = np.array(P); k = np.unique(np.round(P / 1.5).astype(int), axis=0, return_index=True)[1]; return P[k]
CLOSED = None
def closed(L, part, isl):
    """Streets that OpenStreetMap leaves out because they are closed for works: grey areas along kerbs that have no street beside them, between the city's lines and open to a known street."""
    global CLOSED
    CLOSED = [shapely.STRtree(q) for q in ([line(p) for _, _, p in L], part, [g for _, g in pickle.load(open(RAW / "lots.pkl", "rb"))], isl)]; P = np.array([(q.x, q.y) for c, _, p in L if c in KERBED for g in (line(p),) for n in (max(1, int(g.length / 4)),) for q in shapely.line_interpolate_point(g, (np.arange(n) + .5) / n, normalized=True)])
    lone = np.ones(len(P), bool); lone[CLOSED[1].query(shapely.points(P), predicate="dwithin", distance=.6)[0]] = False; spots = [g for g in areas(shapely.union_all(shapely.buffer(shapely.points(P[lone]), 15, quad_segs=2))) if g.area > 1200]
    with Pool(4) as p: return [g for q in p.imap(gaps, spots, chunksize=4) for g in q]
def gaps(spot):
    N, road, lot, isl = [shapely.intersection(T.geometries[T.query(spot, predicate="intersects")], spot.envelope.buffer(3)) for T in CLOSED]; road = together(road); N = shapely.union_all(N); lot = shapely.union_all(lot); out = []
    for g in areas(spot.difference(shapely.union_all([road.buffer(.05), N.buffer(.05), lot, shapely.union_all(isl)])).buffer(-.6).buffer(.6), 40):
        e = g.boundary; on = e.intersection(N.buffer(1.)); mouth = e.intersection(road.buffer(.5)).difference(N.buffer(.7)).length; rim = e.intersection(shapely.union_all([N.buffer(1.), road.buffer(1.)])).length / e.length
        if on.length > .5 * e.length and rim > .9 and mouth > 4 and e.intersection(lot.buffer(1.)).length < .05 * e.length and (t := tone(g)) is not None and t[1] < (20 if mouth < 40 else 30): out.append(g.buffer(.7, join_style="mitre"))
    return out
def roads():
    global LINES
    t = time.time(); L = pickle.load(open(RAW / "pavement.pkl", "rb")); I = [tuple(map(int, k.split("_"))) for k in source()]; a, b = np.min(I, 0), np.max(I, 0); w = (a[0] * C - 60, a[1] * C - 60, b[0] * C + C + 60, b[1] * C + C + 60); far = box(*w); shapely.prepare(far)
    n = len(L); L = mend([q for q in L if q[0] != BRIDGE]) + [q for q in L if q[0] == BRIDGE]; print(len(L) - n, "gaps in the lines closed"); L = [q for q in L if far.intersects(line(q[2]))]; R = [i for i in rings([p for _, _, p in L]) if L[i][0] != BRIDGE]; small = set(R); LINES = Lines([p for i, (k, _, p) in enumerate(L) if k != BRIDGE and i not in small])
    Q = [(f, v, p) for f, v, p in ways(w) if not f & (W.FOOT | W.TUNNEL) and np.hypot(*np.diff(p, axis=0).T).sum() > 3]
    with Pool(4) as p:
        S = p.map(street, Q, chunksize=64); main = [i for i, (q, s) in enumerate(zip(Q, S)) if s[0] is not None and not q[0] & W.BRIDGE]; lots = shapely.STRtree([g for _, g in pickle.load(open(RAW / "lots.pkl", "rb"))]); big = [g for i in rings([p for _, _, p in L], 5000) if i not in small and L[i][0] != BRIDGE for g in (Polygon(L[i][2]).buffer(0),) if not len(lots.query(g.buffer(-3), predicate="intersects")) and (tone(g.buffer(-2)) or (0, 0))[1] > 14]; green = shapely.STRtree(big); N = nodes([line(Q[i][2]) for i in main]); N = N[np.setdiff1d(np.arange(len(N)), green.query(shapely.points(N), predicate="within")[0])]; V = p.map(around, N, chunksize=64)
    part = [S[i][0] for i in range(len(Q)) if S[i][0] is not None] + V; T = shapely.STRtree(part); isl = []
    for i in R:
        g = Polygon(L[i][2]).buffer(0); at = T.query(g.buffer(1.5)); on = shapely.union_all([part[k] for k in at]) if len(at) else Polygon()
        if g.area > .5 and (g.intersection(on).area > .2 * g.area or g.exterior.intersection(on.buffer(1.5)).length > .5 * g.exterior.length): isl.append(g)       # the view stops short of it from some sides
    part += [g.buffer(2) for g in isl]; isl += big; shut = closed([q for q in L if q[0] != BRIDGE], part, isl); part += shut
    km = lambda F: sum(np.hypot(*np.diff(Q[i][2], axis=0).T).sum() for i in range(len(Q)) if F(Q[i][0], S[i][0])) / 1e3; pub = lambda f: not f & W.SERVICE
    print(f"{km(lambda f, s: pub(f) and s is not None):.0f} of {km(lambda f, s: pub(f)):.0f} km of streets have lines,", f"{km(lambda f, s: not pub(f) and s is not None):.0f} of {km(lambda f, s: not pub(f)):.0f} km of service roads;", len(N), "junctions and ends,", len(isl), "islands,", len(big), "of them large and green,", len(shut), "pieces of closed streets,", round(sum(g.area for g in shut)), "m2", f"{time.time() - t:.0f}s")
    pickle.dump(dict(part=shapely.to_wkb(part), shut=shapely.to_wkb(shut), island=shapely.to_wkb(isl), kerb=[p for k, _, p in L if k in KERBED], line=[(k, p) for k, _, p in L]), open(WORK / "streets.pkl", "wb"))
# ---- one block ---------------------------------------------------------------------------------------------------------------
def buildings():
    """The outlines of the buildings on the page, from the published blocks."""
    f = WORK / "outlines.pkl"
    if f.exists(): return shapely.from_wkb(pickle.load(open(f, "rb")))
    out = []
    for k, h in source().items():
        A, _ = unpack((LIVE / f"{k}-{h}.bin.gz").read_bytes()); i, j = map(int, k.split("_"))
        if "hv" not in A: continue
        D = join(A["hv"]).reshape(3, -1)[:2].T.astype(int); N = A["hn"].astype(int); s = np.cumsum(np.r_[0, N[0]]); first = None; e = 0
        for b in range(N.shape[1]):
            d = D[s[b]:s[b + 1]].copy(); first = d[0] if first is None else first + d[0]; d[0] = first; v = np.cumsum(d, 0)[:N[1, b]] / 32 + [i * C + HALF, j * C + HALF]; r = np.nonzero(A["hk"][e:e + N[1, b]] & 2)[0]; e += N[1, b]
            g = [Polygon(v[x:y]).buffer(0) for x, y in zip(r, np.r_[r[1:], N[1, b]]) if y - x > 2]
            if g: out.append(g[0].difference(shapely.union_all(g[1:])) if len(g) > 1 else g[0])
    f.write_bytes(pickle.dumps(shapely.to_wkb(out))); return np.array(out)
def loops(g): return [[np.array(r.coords) for r in (q.exterior, *q.interiors)] for p in areas(g) for q in (shapely.geometry.polygon.orient(p, -1),)]
def cut(op, a, b):
    """intersection or difference of two areas, on a grid that gets coarser when an outline crosses itself."""
    for g in (.01, .03, .07):
        try: return shapely.make_valid(op(shapely.make_valid(a), shapely.make_valid(b), grid_size=g))
        except shapely.errors.GEOSException: pass
    return op(a.buffer(.02), b.buffer(.02))
class Local:
    """A large area in squares of 60 m, so that only what lies near a shape is taken from it."""
    def __init__(self, g):
        def halves(g, x0, y0, n):
            if g.is_empty: return []
            if n == 1: return [g]
            h = n // 2; return [q for a in (0, 1) for c in (0, 1) for q in halves(shapely.intersection(g, box(x0 + a * h * 60, y0 + c * h * 60, x0 + (a + 1) * h * 60, y0 + (c + 1) * h * 60)), x0 + a * h * 60, y0 + c * h * 60, h)]
        self.p = np.array(halves(g, *g.bounds[:2], 32) if not g.is_empty else [], dtype=object); self.t = shapely.STRtree(self.p)
    def off(self, g): k = self.t.query(g, predicate="intersects"); return cut(shapely.difference, g, shapely.union_all(self.p[k])) if len(k) else g
def opened(g, r): return g.buffer(-r, join_style="mitre").buffer(r + .01, join_style="mitre")
def mouths(p, road, lots):
    """From where a drive ends at the lot line, on to the street: the piece that the survey of the lots leaves out. It gets half a metre wider on either side at the kerb."""
    out = []; shapely.prepare(lots); T = shapely.STRtree(shapely.linestrings(np.vstack([np.lib.stride_tricks.sliding_window_view(np.array(r.coords), (2, 2))[:, 0] for g in areas(road) for r in (g.exterior, *g.interiors)])))
    for q in areas(p):
        c = T.query(q, predicate="dwithin", distance=14)
        if not len(c): continue
        edge = shapely.multilinestrings(T.geometries[c]); r = shapely.geometry.polygon.orient(q).exterior; m = max(8, int(r.length / .3)); s = np.arange(m) * r.length / m; a = shapely.get_coordinates(shapely.line_interpolate_point(r, s)); P = shapely.points(a); d = shapely.distance(edge, P); k = (d < 14) & (d > .25)
        if not k.any(): continue
        e = np.full((m, 2), np.nan); e[k] = shapely.get_coordinates(shapely.get_point(shapely.shortest_line(P[k], edge), 1)); v = (e - a) / np.maximum(d, 1e-6)[:, None]; t = np.roll(a, -2, 0) - np.roll(a, 2, 0); t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        k &= (v[:, 0] * t[:, 1] - v[:, 1] * t[:, 0] > .8)       # this side of the drive looks at the street
        f = np.array([.1, .3, .5, .7, .9])[:, None, None]; g = a + (e - a) * f; n = np.nonzero(k)[0]; k[n] = shapely.contains_xy(lots, g[:, n, 0], g[:, n, 1]).sum(0) < 2       # the way there does not lead across a lot
        if not k.any(): continue
        z = 0 if k.all() else int(np.nonzero(~k)[0][0]); K = np.roll(k, -z); c = np.nonzero(np.diff(np.r_[False, K, False].astype(int)))[0].reshape(-1, 2)
        for x, y in c:
            w = (np.arange(x, y) + z) % m
            if (y - x) * r.length / m < 1.8: continue
            A, B = a[w], e[w]; o = B[-1] - B[0]; o = o / max(np.hypot(*o), 1e-6) * min(.5, d[w].min() * .15); B = np.vstack([B[0] - o + v[w[0]] * .3, B + v[w] * .3, B[-1] + o + v[w[-1]] * .3]); g = shapely.make_valid(Polygon(np.vstack([A - v[w] * .1, B[::-1]]))); out += [n for n in areas(g) if n.area > 1]
    return merge(out)
CITY = {}
def city_wide():
    if CITY: return CITY
    S = pickle.load(open(WORK / "streets.pkl", "rb")); L = pickle.load(open(RAW / "lots.pkl", "rb")); P = pickle.load(open(RAW / "paving.pkl", "rb")); cv2.setNumThreads(1); tree = lambda G: shapely.STRtree(list(G)); CITY.update(road=tree(shapely.from_wkb(S["part"])), island=tree(shapely.from_wkb(S["island"])), kerb=tree([line(p) for p in S["kerb"]]), line=tree([line(p) for k, p in S["line"] if k != BRIDGE]), lot=tree([g for _, g in L]), paving=tree(P), house=tree(buildings())); return CITY
def areas_rings(g): return [LineString(q.coords) for p in areas(g) for q in (p.exterior, *p.interiors)]
def entrance(q, rings, road, hard, v):
    """The stretch of street edge that a service road crosses at q: as far to either side as there is paving for cars 2.2 m behind the edge, 6 m where that goes on for more than 14."""
    e = rings.geometries[rings.nearest(q)]; L, s = e.length, e.project(q); t = np.arange(-14, 14.1, .5)
    if L < 40: return None
    at = lambda u: shapely.get_coordinates(shapely.line_interpolate_point(e, u % L)); a, d = at(s + t), at(s + t + .3) - at(s + t - .3); d = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), .01)[:, None]; d *= -1 if shapely.contains_xy(road, *(a[28] + d[28])) else 1; on = shapely.contains_xy(hard, *(a + d * 2.2).T); lo, hi = (next((n / 2 for n in range(2, 29) if not on[28 + z * n]), 0) or 6 for z in (-1, 1)); lo, hi = max(lo, v / 2 + 1), max(hi, v / 2 + 1)
    return LineString(at(s + np.arange(-lo, hi + .1, .5)))
def survey(k):
    H = city_wide(); i, j = map(int, k.split("_")); w = (i * C - 45, j * C - 45, i * C + C + 45, j * C + C + 45); b = box(*w); near = lambda n: list(H[n].geometries[H[n].query(b)]); A, _ = unpack((LIVE / f"{k}-{source()[k]}.bin.gz").read_bytes()); pond = Polygon()
    if "wv" in A: v = np.cumsum(join(A["wv"].reshape(4, -1), "<i4").reshape(3, -1), axis=1)[:2].T / 32 + [i * C + HALF, j * C + HALF]; pond = shapely.union_all(shapely.make_valid(shapely.polygons(v[np.cumsum(join(A["wf"].reshape(4, -1), "<i4")).reshape(-1, 3)])), grid_size=.01).buffer(.5)
    road = together(near("road")).intersection(b); L = shapely.union_all([g.intersection(b) for g in near("line")]).buffer(.35); full = []
    for p in areas(road):       # a hole that the lines do not go round is a gap between two views, not an island
        full.append(Polygon(p.exterior, [h for h in p.interiors if (g := Polygon(h)).area > 400 or g.area > 1 and h.intersection(L).length > .6 * h.length]))
    road = opened(cut(shapely.difference, merge(full), merge(near("island"))), .7); shapely.prepare(road); lots = merge(near("lot")).buffer(0); house = merge([g.buffer(.3) for g in near("house")]); walk, dark, light = [], [], []
    R, U = Local(road), Local(house)
    for g in near("paving"):
        g = U.off(R.off(cut(shapely.intersection, g, b))); g = merge([q for q in areas(g) if q.intersection(pond).area < .4 * q.area]).difference(pond) if g.intersects(pond) else g
        if g.is_empty: continue
        wide = cut(shapely.intersection, g.buffer(-1.15, join_style="mitre").buffer(1.16, join_style="mitre"), g); walk += [q for q in areas(opened(cut(shapely.difference, g, wide), .3)) if q.area > .6]      # what a car can stand on, and the rest
        room = cut(shapely.intersection, wide.buffer(-4.5).buffer(5, join_style="mitre"), wide) if wide.area > 420 else wide
        for q in areas(room, .5) + areas(cut(shapely.difference, wide, room), .5): (light if ((v := pale(q.buffer(-.3))) is None or v > 0) and not worn(q) else dark).append(q)
    lot, drive = merge(dark), merge(light); front = mouths(merge([lot, drive]), road, lots) if not road.is_empty else Polygon(); Q = Local(lot); front = [Q.off(U.off(p)) for q in areas(front) for p in verge(q, road)]; black = [q for q in front if lot.distance(q) < .2 and drive.distance(q) > .2 and road.boundary.intersection(q.buffer(.4)).length < 16 and (pale(q) or 0) < -40]; lot = merge([lot] + black); drive = merge([drive] + front); front = merge(front); hard = merge([road, lot, drive]); stub, foot, doors = [], [], []
    off = Beside(hard.buffer(.3)); known = Beside(merge(near("paving")).buffer(1.))
    for f, v, p in ways(w):
        g = line(p).intersection(b)
        if f & (W.TUNNEL | W.BRIDGE) or g.is_empty: continue
        if f & W.SERVICE and not road.is_empty: doors += [(q, max(v, 3.6)) for q in shapely.get_parts(g.intersection(road.boundary)) if q.geom_type == "Point" and not q.is_empty]
        if f & W.SERVICE: stub += [q.buffer(max(v, 3.6) / 2) for q in shapely.get_parts(off.off(g)) if 1 < q.length < 26 and q.distance(road) < 1 and lots.intersection(q).length < .4 * q.length]       # the entrance of a car park
        elif f & W.FOOT: foot += [q.buffer(v / 2) for q in shapely.get_parts(known.off(g)) if q.length > 2.5]
    lot = merge([lot] + stub); Z = Local(lot); foot = merge([Z.off(U.off(R.off(q))) for q in areas(merge(foot))]) if foot else Polygon()
    # the kerb stops where a car can drive over it: at whatever meets the street over less than 16 m, and where a service road of OpenStreetMap comes in. A square or a wide walk along the street keeps it
    edge = road.boundary; gap = [q for g in areas(merge([drive, lot])) for q in shapely.get_parts(shapely.line_merge(edge.intersection(g.buffer(.4)))) if q.geom_type == "LineString" and q.length < 16]
    if doors: rings = shapely.STRtree(areas_rings(road)); car = merge([drive, lot]).buffer(.3); shapely.prepare(car); gap += [g for q, v in doors if (g := entrance(q, rings, road, car, v)) is not None]
    gap = Beside(merge([q.buffer(.9, cap_style="square") for q in gap]))       # .9 further on either side, because edges.py widens the kerb lines by .8
    D = dict(mc=[], road=[(1050, r) for r in loops(road)] + [(1065, r) for r in loops(merge([R.off(q) for q in areas(lot)]))], light=loops(merge([Z.off(R.off(q)) for q in areas(drive)])), walk=[(0, r) for r in loops(merge(walk)) + loops(foot)], kerb=[(0, [np.array(q.coords)]) for g in near("kerb") for q in shapely.get_parts(gap.off(g.intersection(b))) if q.geom_type == "LineString" and q.length > 1.2])
    f = FETCHED / f"{k}.pkl"; t = f.with_suffix(".part"); t.write_bytes(pickle.dumps(D)); t.rename(f); return dict(road=road.area, lot=lot.area, drive=drive.area, front=front.area, walk=sum(g.area for g in walk), foot=foot.area)
def kerbs(k):
    """Kerbs where the city has no lines: along streets that OpenStreetMap gives a sidewalk or a kerb."""
    i, j = map(int, k.split("_")); g = made(i, j); D = pickle.loads((FETCHED / f"{k}.pkl").read_bytes()); here = merge([shape(r) for c, r in D["road"] if c == 1050]).buffer(12); far = [line(p).buffer(v / 2 + 4) for f, v, p in ways((i * C, j * C, i * C + C, j * C + C)) if f & W.KERB and not f & (W.FOOT | W.TUNNEL | W.SERVICE)]
    q = g["road"].boundary.intersection(merge(far).difference(here)).difference(g["light"].buffer(1.7)) if far else Polygon(); out = [np.array(s.coords) for s in shapely.get_parts(shapely.line_merge(q) if q.geom_type == "MultiLineString" else q) if s.geom_type == "LineString" and s.length > 3]
    (FETCHED / f"{k}.kerbs").write_bytes(pickle.dumps(out)); return dict(road=g["road"].area, kerb=sum(line(p).length for p in out) * 1e4)
STEPS = {}
def guard(q):
    cmd, k = q
    try: return k, STEPS[cmd](k)
    except Exception: import traceback; return k, traceback.format_exc()[-900:]
if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    if cmd in ("survey", "kerbs"):
        t = time.time(); B = blocks(a); STEPS.update(survey=survey, kerbs=kerbs); bad = 0; S = {}
        if cmd == "survey": buildings(); city_wide()
        with Pool(4) as p:
            for n, (k, r) in enumerate(p.imap_unordered(guard, [(cmd, k) for k in B])):
                if isinstance(r, str): bad += 1; print(k, r, flush=True); continue
                for q, v in r.items(): S[q] = S.get(q, 0) + v
                if n % 20 == 19: print(n + 1, f"{time.time() - t:.0f}s", flush=True)
        print(len(B) - bad, "blocks,", bad, "failed; hectares", {q: round(v / 1e4, 1) for q, v in S.items()}, "(kerb in metres)" if cmd == "kerbs" else "", f"{time.time() - t:.0f}s"); raise SystemExit(bad > 0)
    if cmd == "fetch": fetch()
    elif cmd == "roads": roads()
