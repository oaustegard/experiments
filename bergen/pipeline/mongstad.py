"""The oil refinery at Mongstad, measured from the laser survey: tanks, columns, stacks, pipe racks, plant, jetties. OpenStreetMap has the tanks and the tall
things as such, and the rest of the plant not at all, so cells.py made houses of the tanks and trees of the columns.

  AREA=region python3 mongstad.py            measures, writes data/region/mongstad.json and a picture of it in work/region/mongstad.png
  AREA=region python3 mongstad.py write      and also mends the published cells: tanks are no houses, plant is no wood, the yards are gravel

What it cannot tell from the survey is traced in mongstad.json beside this file. Run `write` once on freshly made cells, after cells.py; a second run changes nothing."""
import io, json, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import cv2, numba, numpy as np, shapely
from scipy import ndimage as ni
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize
from common import HERE, ORIGIN, OUT, RAW, UA, WORK
from heights import homes, inbox, join, save, split, unpack
DIR = RAW / "mongstad"; BOX = (-15000, 46000, -11000, 49000); J = json.loads((HERE / "mongstad.json").read_text())
YARD = ("industrial", "commercial", "retail", "harbour", "port", "railway", "garages", "quarry")     # as in cells.py

# ---- sources ------------------------------------------------------------------------------------------------------------
def get(url, data=None): return urllib.request.urlopen(urllib.request.Request(url, data=data, headers={"User-Agent": UA}), timeout=100).read()
def survey(service, res):
    """A height model of Kartverket over BOX, north up, fetched in squares."""
    import rasterio
    st = int(1000 * min(res, 1)); x0, y0, x1, y1 = BOX; n = round(st / res)
    def one(p):
        q = dict(bbox=f"{ORIGIN[0] + p[0]},{ORIGIN[1] + p[1]},{ORIGIN[0] + p[0] + st},{ORIGIN[1] + p[1] + st}", bboxSR=25832, imageSR=25832, size=f"{n},{n}", format="tiff", pixelType="F32", noData=-9999, interpolation="RSP_BilinearInterpolation", compression="LZ77", f="image")
        for k in range(4):
            try: b = get(f"https://hoydedata.no/arcgis/rest/services/{service}/ImageServer/exportImage?" + urllib.parse.urlencode(q)); a = rasterio.open(io.BytesIO(b)).read(1); return np.where((a < -500) | ~np.isfinite(a), np.nan, a).astype("f4")
            except Exception:
                if k == 3: raise
                time.sleep(2)
    P = [(x, y) for y in range(y1 - st, y0 - 1, -st) for x in range(x0, x1, st)]; m = (x1 - x0) // st
    with ThreadPoolExecutor(8) as ex: R = list(ex.map(one, P))
    return np.vstack([np.hstack(R[i:i + m]) for i in range(0, len(R), m)])
def sources():
    DIR.mkdir(parents=True, exist_ok=True)
    for name, service, res in (("dom05", "NHM_DOM_25832", .5), ("dtm1", "NHM_DTM_25832", 1)):
        if not (DIR / f"{name}.npy").exists(): np.save(DIR / f"{name}.npy", survey(service, res))
    from pyproj import Transformer
    if not (DIR / "osm.json").exists():
        T = Transformer.from_crs(25832, 4326, always_xy=True); c = [T.transform(ORIGIN[0] + x, ORIGIN[1] + y) for x in BOX[::2] for y in BOX[1::2]]; b = ",".join(f"{f(q[k] for q in c):.5f}" for f, k in ((min, 1), (min, 0), (max, 1), (max, 0)))
        (DIR / "osm.json").write_bytes(get("https://overpass.kumi.systems/api/interpreter", urllib.parse.urlencode({"data": f"[out:json][timeout:90];(nwr({b}););out body geom;"}).encode()))
    T = Transformer.from_crs(4326, 25832, always_xy=True); at = lambda lon, lat: np.column_stack(T.transform(lon, lat)) - ORIGIN; tanks, tall, houses, roads, yards = [], [], [], [], []
    for e in json.loads((DIR / "osm.json").read_text())["elements"]:
        t = e.get("tags", {}); m = t.get("man_made")
        if e["type"] == "node" and m in ("chimney", "tower", "flare", "mast") and t.get("height"): tall.append((m, *at([e["lon"]], [e["lat"]])[0], float(t["height"]), "aeroway:light" in t))
        if e["type"] == "way" and e.get("geometry"):
            p = at([q["lon"] for q in e["geometry"]], [q["lat"] for q in e["geometry"]])
            if m == "storage_tank": tanks.append((e["id"], *p[:-1].mean(0), np.hypot(*(p[:-1] - p[:-1].mean(0)).T).mean()))
            elif "building" in t and len(p) > 3: houses.append(Polygon(p))
            if "highway" in t: roads.append((t, p))
            elif t.get("landuse") in YARD or t.get("amenity") == "parking": yards.append((t, p))
        if e["type"] == "relation" and t.get("landuse") in YARD: yards += [(t, np.array(q.exterior.coords)) for q in polygonize([LineString(at([q["lon"] for q in m["geometry"]], [q["lat"] for q in m["geometry"]])) for m in e["members"] if m.get("role") == "outer" and m.get("geometry")])]
    return np.load(DIR / "dom05.npy"), np.load(DIR / "dtm1.npy"), tanks, tall, houses, (roads, yards)

# ---- measuring ----------------------------------------------------------------------------------------------------------
def look(a, x, y, res): r = np.clip(((BOX[3] - np.asarray(y)) / res).astype(int), 0, a.shape[0] - 1); c = np.clip(((np.asarray(x) - BOX[0]) / res).astype(int), 0, a.shape[1] - 1); return a[r, c]
def patch(a, x, y, R, res):
    r0, r1, c0, c1 = int((BOX[3] - y - R) / res), int((BOX[3] - y + R) / res), int((x - R - BOX[0]) / res), int((x + R - BOX[0]) / res); g = np.mgrid[r0:r1, c0:c1]
    return a[r0:r1, c0:c1], BOX[0] + (g[1] + .5) * res, BOX[3] - (g[0] + .5) * res
def tank(dom, x, y, r):
    """Middle, radius, foot, height of the shell and of the roof's peak above it."""
    z, X, Y = patch(dom, x, y, r + 7, .5); z = np.nan_to_num(z, nan=0); d = np.hypot(X - x, Y - y); foot = np.percentile(z[(d > r + 2.5) & (d < r + 6)], 20); top = np.median(z[d < r * .6])
    lab, _ = ni.label(z > foot + .55 * (top - foot)); m = lab == np.bincount(lab[(d < r * .5) & (lab > 0)]).argmax(); m &= d < r + 2.5; x, y, R = X[m].mean(), Y[m].mean(), np.sqrt(m.sum() * .25 / np.pi); d = np.hypot(X - x, Y - y)
    eave = np.median(z[(d > R * .86) & (d < R * .95)]); peak = np.median(z[d < max(1., R * .12)]); return [x, y, R, foot, eave - foot, max(peak - eave, .02 * R)]
def grid(dom, dtm):
    """Heights above the ground on a 1 m grid that lies along the streets of the plant: u to the north-east, v to the north-west."""
    a = np.radians(J["turn"]); E = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]); O = np.array([-13100., 47280.]); n = 1100; g = np.arange(-n, n) + .5; V, Un = np.meshgrid(g, g, indexing="ij"); s = []
    p = O + Un[..., None] * E[0] + V[..., None] * E[1]; fill = lambda polys: cv2.fillPoly(np.zeros((2 * n, 2 * n), "u1"), [np.round((np.array(q) - O) @ E.T + n - .5).astype("i4") for q in polys], 1) > 0
    for du in (-.25, .25):
        for dv in (-.25, .25): q = p + du * E[0] + dv * E[1]; s.append(look(dom, q[..., 0], q[..., 1], .5))
    g0 = look(dtm, p[..., 0], p[..., 1], 1); z = np.sort(np.nan_to_num(np.stack(s), nan=-99), 0)[2]; z = np.where(z < -50, g0, z); return z - g0, g0, p, E, O, n, fill
@numba.njit
def largest(m):
    """Largest rectangle of ones: rows r0..r1, columns c0..c1."""
    H, W = m.shape; h = np.zeros(W + 1, np.int64); best = (0, 0, 0, 0, 0); st = np.zeros(W + 2, np.int64)
    for r in range(H):
        for c in range(W): h[c] = h[c] + 1 if m[r, c] else 0
        k = 0
        for c in range(W + 1):
            while k and h[st[k - 1]] >= h[c]:
                k -= 1; t = h[st[k]]; l = st[k - 1] + 1 if k else 0; s = t * (c - l)
                if s > best[0] and t: best = (s, r - t + 1, r + 1, l, c)
            st[k] = c; k += 1
    return best
def cover(m, least, side):
    """Rectangles that cover a mask, the largest first."""
    out = []; lab, n = ni.label(m)
    for k, w in enumerate(ni.find_objects(lab)):
        q = lab[w] == k + 1
        while q.sum() >= least:
            s, r0, r1, c0, c1 = largest(q)
            if s < least or min(r1 - r0, c1 - c0) < side: break
            q[r0:r1, c0:c1] = False; out.append((r0 + w[0].start, r1 + w[0].start, c0 + w[1].start, c1 + w[1].start))
    return out
def level(dom, x, y, r, pc): return float(np.nanpercentile(patch(dom, x, y, r, .5)[0], pc))
def measure():
    dom, dtm, osm, tall, houses, _ = sources(); out = {}; zg = lambda x, y: round(float(look(dtm, x, y, 1)), 1)
    T = [(i, *tank(dom, x, y, r)) for i, x, y, r in osm] + [(0, *tank(dom, *q)) for q in J["tanks"]]; out["tanks"] = [[*np.round(t[1:], 2).tolist(), 1 if t[0] % 10000 in J["white"] or not t[0] else 2 if t[0] % 10000 in J["rust"] else 0] for t in T]
    h, g0, p, E, O, n, fill = grid(dom, dtm); area = fill(J["area"]) & ~fill(J["wild"]); at = lambda q: (np.array(q) - O) @ E.T + n - .5; process = fill(J["process"]); off = np.zeros(h.shape, "u1")
    disc = lambda m, x, y, r: cv2.circle(m, tuple(int(round(v)) for v in at((x, y))), int(round(r)), 1, -1)
    for t in T: disc(off, t[1], t[2], t[3] + 1.6)
    for q in J["spheres"]: disc(off, *q, 8.5)
    for q in J["silos"]: disc(off, *q[:2], q[2] + 2)
    # buildings more than 15 m high among the process plant are structures of steel, whatever the map calls them
    halls = [q for q in houses if q.area > 250 and (m := fill([np.array(q.exterior.coords)]) & process).any() and np.nanpercentile(h[m], 60) > 15]; houses = [q for q in houses if not any(q is k for k in halls)]
    off = (off > 0) | fill([np.array(k.exterior.coords) for q in houses for k in getattr(q.buffer(1.2), "geoms", [q.buffer(1.2)])]); h = np.where(area & ~off, h, 0).astype("f4")
    strip = lambda P, w: cv2.polylines(np.zeros(h.shape, "u1"), [np.round(at(P)).astype("i4")], False, 1, max(1, int(round(w)))) > 0
    # ---- columns and stacks: what stands more than 7 m above everything within 3 m of it. Where there is no plant such things are lamp masts.
    low = cv2.morphologyEx(h, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))); lab, _ = ni.label(h - low > 7); C, lamps = [], []; beside = np.zeros(h.shape, bool)
    for w, *P in J["racks"]: beside |= strip(P, w + 4)
    for i, w in enumerate(ni.find_objects(lab)):
        m = lab[w] == i + 1; s = m.sum(); z = h[w][m]; q = p[w][m]; H = z.max(); m2 = z > .8 * H
        if not process[w][m].any():
            if s < 14 and H < 40: lamps.append([*q.mean(0), H])
        elif 3 <= s <= 40 and H > (16 if beside[w][m].any() else 11): C.append(["column", *q[m2].mean(0), H, float(np.clip(np.sqrt(m2.sum() / np.pi) * .85, .7, 2.6)), 0])
    done = []
    for kind, x, y, H, red in tall:
        if not (-14000 < x < -12000 and 46300 < y < 48900): continue
        near = [c for c in C if np.hypot(c[1] - x, c[2] - y) < 7]; z = np.nanmax(patch(dom, x, y, 4, .5)[0]) - zg(x, y); H = max(H, z) if z < H * 1.15 else H; kind = "column" if kind == "tower" else kind
        if near: c = max(near, key=lambda c: c[3]); C = [c for c in C if not any(c is q for q in near)]; x, y, r = c[1], c[2], c[4]
        else: r = dict(chimney=2., column=1.6, flare=.5, mast=.4)[kind]
        done.append([kind, x, y, H, max(r, 1.9) if kind == "chimney" and H > 90 else r, int(red)])
    out["tall"] = [[c[0], *np.round([c[1], c[2], zg(c[1], c[2]), c[3], c[4]], 2).tolist(), c[5]] for c in done + C]; out["lamps"] = [[*np.round(l[:2], 1).tolist(), zg(*l[:2]), round(float(l[2]), 1)] for l in lamps]
    h = np.where(cv2.dilate((h - low > 7).astype("u1"), np.ones((3, 3), "u1")) > 0, low, h); plant = h.copy()
    # ---- racks: as high as most of the survey's points on them
    out["racks"] = []
    for w, *P in J["racks"]:
        m = strip(P, w + 1) & (g0 > .5); v = h[m & (h > 2)]; z = float(np.percentile(v, 55)) if len(v) > 20 else 5.; h = np.where(strip(P, w + 2) & (h < z + 3), 0, h); out["racks"].append([round(z, 1), w, *[[*q, zg(*q)] for q in densify(P, 40)]])
    for w, *P in J["tracks"]: h[strip(P, w + 3)] = 0
    out["tracks"] = [[w, *[[*q, zg(*q)] for q in densify(P, 25)]] for w, *P in J["tracks"]]
    # ---- plant, one band of heights after the other from the top: rectangles
    S = []; edges = [2.4, 4, 6, 9, 13, 18, 25, 35, 50, 200]; left = h > 2.4
    for a, b in list(zip(edges[:-1], edges[1:]))[::-1]:
        m = ni.binary_opening(ni.binary_closing(left & (h >= a), np.ones((3, 3))), np.ones((2, 2))) & left
        for r0, r1, c0, c1 in cover(m, 9 if a > 5 else 14, 2):
            q = h[r0:r1, c0:c1]; z = float(np.percentile(q, 70)); left[r0:r1, c0:c1] = False; c = O + ((c0 + c1) / 2 - n) * E[0] + ((r0 + r1) / 2 - n) * E[1]; f = q[1:-1, 1:-1] if min(q.shape) > 4 else q
            S.append([*np.round([*c, c1 - c0, r1 - r0, np.median(g0[r0:r1, c0:c1]), z], 1).tolist(), round(float(np.median(np.abs(f - np.median(f)))), 2)])
    out["plant"] = S
    # ---- pipes that lie on the ground, side by side: low, rough and long
    m = area & ~off & (h > .3) & (h < 2.4) & (g0 > 1); d = ni.uniform_filter(m.astype("f4"), 5) > .62; out["beds"] = []
    for r0, r1, c0, c1 in cover(ni.binary_opening(d, np.ones((3, 3))), 70, 4):
        L, W = max(r1 - r0, c1 - c0), min(r1 - r0, c1 - c0); q = h[r0:r1, c0:c1]; rough = np.abs(np.diff(q, axis=0)).mean() + np.abs(np.diff(q, axis=1)).mean()
        if L > 2 * W or rough > .3: c = O + ((c0 + c1) / 2 - n) * E[0] + ((r0 + r1) / 2 - n) * E[1]; out["beds"].append(np.round([*c, c1 - c0, r1 - r0, np.median(g0[r0:r1, c0:c1]), np.clip(np.percentile(q, 80), .5, 2)], 1).tolist())
    # ---- what is traced, at the height of the survey
    out["bunds"] = [[[*q, zg(*q)] for q in densify(P, 12)] for P in J["bunds"]]; out["spheres"] = [[*q, (z := zg(q[0] + 9, q[1] + 9)), round(level(dom, *q, 5, 100) - z, 1)] for q in J["spheres"]]; out["silos"] = [[*q, zg(*q[:2]), round(level(dom, *q[:2], 4, 80) - zg(*q[:2]), 1)] for q in J["silos"]]; out["belts"] = []
    for w, *P in J["belts"]:
        q = densify(P, 14); z = np.array([level(dom, *a, 2.5, 88) for a in q]); z[1:-1] = np.median([z[:-2], z[1:-1], z[2:]], 0); out["belts"].append([w, *[[*np.round([*a, t, zg(*a)], 1).tolist()] for a, t in zip(q, z)]])
    G = []
    for q in J["decks"]:
        x0, y1 = min(a[0] for a in q), max(a[1] for a in q); b = [int((x0 - BOX[0]) * 2), int((BOX[3] - y1) * 2)]; r = np.array([[(a[0] - x0) * 2, (y1 - a[1]) * 2] for a in q]).astype("i4"); m = cv2.fillPoly(np.zeros((r[:, 1].max() + 1, r[:, 0].max() + 1), "u1"), [r], 1) > 0; z = float(np.nanpercentile(dom[b[1]:b[1] + m.shape[0], b[0]:b[0] + m.shape[1]][m], 30)); G.append([round(z, 1), *q])
    out["decks"] = G; z = G[0][0]; out["dolphins"] = [[*q, z] for q in J["dolphins"]]; out["walks"] = J["walks"]; ground = lambda x, y: max(z if min(Polygon(g[1:]).distance(Point(x, y)) for g in G) < 3 else 0, zg(x, y))
    out["quay_racks"] = [[round(float(np.median([level(dom, *a, w / 3, 60) for a in densify(P, 6)])) - z, 1), w, *[[*q, z] for q in P]] for w, *P in J["quay_racks"]]; out["arms"] = [[*q, round(max(ground(*q[:2]), 2.8), 1)] for q in J["arms"]]; out["gangways"] = [[*q, (b := round(ground(*q), 1)), round(level(dom, *q, 3, 100) - b, 1)] for q in J["gangways"]]
    out |= dict(ships=J["ships"], tugs=J["tugs"], turn=J["turn"]); return out, dict(plant=plant, p=p, area=area, dom=dom, dtm=dtm, halls=halls)
def densify(P, step):
    L = LineString(P); s = sorted({0., L.length, *[L.project(Point(q)) for q in P[1:-1]], *np.linspace(0, L.length, max(2, int(L.length / step) + 1)).tolist()}); s = [a for k, a in enumerate(s) if k == 0 or a - s[k - 1] > .5]; return [np.round(L.interpolate(a).coords[0], 1).tolist() for a in s]

def picture(out, M):
    k = 2; x0, y0, x1, y1 = -13650, 46400, -12300, 48200; r = lambda q: ((q[0] - x0) * k, (y1 - q[1]) * k); from PIL import Image, ImageDraw
    z = np.nan_to_num(M["dom"][int((BOX[3] - y1) * 2):int((BOX[3] - y0) * 2), int((x0 - BOX[0]) * 2):int((x1 - BOX[0]) * 2)]); gy, gx = np.gradient(z, .5); im = Image.fromarray(np.clip(90 + 60 * (gy - gx), 20, 200).astype("u1")).convert("RGB"); d = ImageDraw.Draw(im); a = np.radians(out["turn"]); E = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
    def rect(q, c): m = np.array(q[:2]); d.polygon([r(m + s * q[2] / 2 * E[0] + t * q[3] / 2 * E[1]) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))], outline=c)
    for q in out["beds"]: rect(q, (120, 255, 120))
    for q in out["plant"]: rect(q, (255, 200, 60) if q[6] > .35 else (90, 190, 255))
    for q in out["racks"]: d.line([r(v) for v in q[2:]], fill=(255, 90, 255), width=2)
    for q in out["bunds"]: d.line([r(v) for v in q], fill=(255, 255, 255))
    for q in out["belts"] + out["tracks"] + out["quay_racks"] + out["decks"]: d.line([r(v) for v in q[1:] if type(v) is list], fill=(255, 60, 60), width=2)
    for x, y, *_ in out["lamps"]: d.point([r((x + a, y + b)) for a in (-.5, 0, .5) for b in (-.5, 0, .5)], fill=(255, 255, 0))
    for x, y, R, _ in out["dolphins"]: d.ellipse([*r((x - R, y + R)), *r((x + R, y - R))], outline=(255, 60, 60))
    for x, y, R, *_ in out["tanks"]: d.ellipse([*r((x - R, y + R)), *r((x + R, y - R))], outline=(255, 120, 90), width=2)
    for kind, x, y, _, H, R, _ in out["tall"]: R = max(R, 1.5); d.ellipse([*r((x - R, y + R)), *r((x + R, y - R))], outline=(255, 40, 40), width=2)
    im.save(WORK / "mongstad.png")

# ---- mending the published cells ----------------------------------------------------------------------------------------
C, Q, TREE, SD = 2000, 32, 6.25, 24.
CELLS = [(-7, 23), (-7, 24), (-8, 23), (-6, 23), (-8, 24)]
def without(A, tanks, halls, o):
    """The houses of a cell without those that are tanks or plant."""
    H = homes(A); xy = H[:, :2] / Q + o; T = np.array(tanks); d = np.hypot(*(xy[:, None] - T[None, :, :2]).transpose(2, 0, 1)); keep = ~((d < 4) & (np.abs(H[:, 2:] / Q - T[:, 2]) < 4)).any(1) & ~shapely.contains_xy(halls, *xy.T)
    if keep.all(): return A, 0
    n, k, t = A["hn"].astype(int); at = lambda c: np.r_[0, np.cumsum(c)]; own = lambda c: np.repeat(keep, c); V = join(A["hv"], "<i2").reshape(3, -1).T.copy(); v0 = at(n)[:-1]; first = np.cumsum(V[v0, :2].astype(int), 0); V[v0[keep], :2] = np.diff(first[keep], axis=0, prepend=[[0, 0]]).astype("<i2")
    z = join(A["hz"], "<i2"); return A | dict(hv=split(V[own(n)].T.astype("<i2").copy()), hn=A["hn"][:, keep], hf=A["hf"][own(3 * t)], hk=A["hk"][own(k)], hz=split(z[keep].astype("<i2")), hb=A["hb"][keep], hc=A["hc"][:, keep]), int((~keep).sum())
def felled(A, ij, off):
    """The trees of a cell without those in the squares `off`. A tree that stands alone now where a wood was stays where the page drew it."""
    from cells import jhash
    t = A["t"].copy(); r, c = np.mgrid[0:320, 0:320]; dense = lambda t: ni.uniform_filter((t > 0).astype("f4"), 3) > .5; was = (t > 0) & ~dense(t); spot = np.zeros(t.shape, "u1"); spot[was] = A["ts"]; u = (t > 0) & dense(t)
    a, b = jhash(ij[0] * 8191 + c, ij[1] * 131071 + r), jhash(r + 77, c + ij[0]); spot[u] = ((a * 8).astype(int) | (b * 8).astype(int) << 3)[u]; n = int(((t > 0) & off).sum()); t[off] = 0; return A | dict(t=t, ts=spot[(t > 0) & ~dense(t)]), n
def gravel(A, w, roads, yards):
    """The map of the ground, with the yards of works as gravel and only roads and car parks as asphalt."""
    from cells import CAR, width
    g = cv2.imdecode(A["g"], cv2.IMREAD_COLOR); n = 4096; k = C / n; px = lambda p: np.round(np.column_stack([(p[:, 0] - w[0]) / k, (w[3] - p[:, 1]) / k]) * 16).astype("i4"); car, yard = np.zeros((n, n), "u1"), np.zeros((n, n), "u1")
    for t, p in roads:
        if t["highway"] in CAR and t.get("area") != "yes" and width(t): cv2.polylines(car, [px(p)], False, 1, max(1, round(width(t) / k)), cv2.LINE_8, 4)
    for t, p in yards: cv2.fillPoly(car if "amenity" in t else yard, [px(p)], 1, cv2.LINE_8, 4)
    d = np.minimum(cv2.distanceTransform(car, cv2.DIST_L2, 5), 5.3 / k) - np.minimum(cv2.distanceTransform(1 - car, cv2.DIST_L2, 5), 5.3 / k); red = np.clip(128 + cv2.resize(d * k, (1024, 1024), interpolation=cv2.INTER_AREA) * SD, 0, 255).astype("u1")
    near = cv2.resize(cv2.dilate(yard, np.ones((25, 25), "u1")), (1024, 1024), interpolation=cv2.INTER_NEAREST) > 0; near[:, :max(0, int((-15100 - w[0]) / C * 1024))] = False
    if np.abs(red[near].astype(int) - g[..., 2][near]).max(initial=0) < 60: return A
    g[..., 2] = np.where(near, red, g[..., 2])
    # from above the ground among the plant is mostly shadow and soot; it is concrete and gravel
    c = cv2.imdecode(A["c"], cv2.IMREAD_COLOR); m = c.shape[0]; plant = np.zeros((m * 4, m * 4), "u1")
    for q in J["process"]: q = np.array(q, float); cv2.fillPoly(plant, [np.round(np.column_stack([q[:, 0] - w[0], w[3] - q[:, 1]]) / C * m * 4).astype("i4")], 1)
    b = cv2.GaussianBlur(cv2.resize(plant.astype("f4"), (m, m), interpolation=cv2.INTER_AREA), (5, 5), 0)[..., None] * .7; c = np.round(c * (1 - b) + np.array([118., 128, 134]) * b).astype("u1") if plant.any() else None
    return A | ({} if c is None else dict(c=np.frombuffer(cv2.imencode(".webp", c, [cv2.IMWRITE_WEBP_QUALITY, 85])[1].tobytes(), "u1"))) | dict(g=np.frombuffer(cv2.imencode(".webp", g, [cv2.IMWRITE_WEBP_QUALITY, 80])[1].tobytes(), "u1"))
def mend(out, halls):
    halls = shapely.union_all(halls)
    *_, (roads, yards) = sources(); tanks = [t[:3] for t in out["tanks"]]; L = np.array([l[:2] for l in out["lamps"] if l[3] <= 12]); a0 = np.radians(J["turn"])
    P = [Polygon(q) for q in J["area"]]; wild = shapely.union_all([Polygon(q) for q in J["wild"]]); lines = [LineString([p[:2] for p in q[2:]]).buffer(q[1] / 2 + 3) for q in out["racks"] + out["quay_racks"]] + [LineString([p[:2] for p in q[1:]]).buffer(q[0] / 2 + 3) for q in out["tracks"] + out["belts"]]; spots = [Point(q[:2]).buffer(q[2] + 5) for q in out["tanks"] + out["dolphins"] + out["silos"]] + [Point(q[1:3]).buffer(q[5] + 3) for q in out["tall"]]
    ships = [LineString([q[:2], q[2:4]]).buffer(q[4] / 2 + 8) for q in out["ships"]]; bare = shapely.union_all([shapely.union_all(P).difference(wild), *lines, *spots, *ships, *[Point(q[:2]).buffer(30) for q in out["arms"]], *[Point(q[:2]).buffer(15) for q in out["gangways"]], *[Polygon(q[1:]).buffer(5) for q in out["decks"]]]); shapely.prepare(bare)
    for i, j in CELLS:
        f = OUT / f"{i}_{j}.bin.gz"; A, m = unpack(f); A = dict(A); w = (i * C, j * C, i * C + C, j * C + C); o = np.array([w[0] + 1000, w[1] + 1000]); size = f.stat().st_size; g0 = A["g"]
        if m.get("works"): print(i, j, "was mended before"); continue
        A, n = without(A, tanks, halls, o) if "hv" in A else (A, 0); r, c = np.mgrid[0:320, 0:320]; A, k = felled(A, (i, j), shapely.intersects_xy(bare, w[0] + (c + .5) * TREE, w[3] - (r + .5) * TREE)); A = gravel(A, w, roads, yards)
        l = L[inbox(w, L)]
        if len(l): l = np.round((l - o) * 8).astype("<i2"); old = join(A["l"], "<i2").reshape(2, -1).T if "l" in A else np.zeros((0, 2), "<i2"); A["l"] = split(np.vstack([old, l]).T.astype("<i2").copy()); A["la"] = np.r_[A.get("la", np.zeros(0, "u1")), np.full(len(l), a0 / (2 * np.pi) * 255, "u1")]
        if not (n or k or len(l) or A["g"] is not g0): print(i, j, "has nothing to mend"); continue
        m["works"] = 1; save(f, A, m); print(i, j, n, "tanks and halls and", k, "trees out,", len(l), "lamps in,", size, "->", f.stat().st_size, "bytes")
    f = OUT / "homes.bin.gz"; A, m = unpack(f); K = A["k"].astype(int).reshape(-1, 3).copy(); p = join(A["p"], "<i2").reshape(3, -1).astype(int).copy(); keep = np.ones(p.shape[1], bool); n = 0
    for q in K:
        s = slice(n, n + q[2]); n += q[2]
        if tuple(q[:2]) not in CELLS: continue
        z = np.cumsum(p[:, s], 1); d = np.hypot(*((z[:2].T / 2 + q[:2] * C)[:, None] - np.array(tanks)[None, :, :2]).transpose(2, 0, 1)); ok = ~(d < 4).any(1) & ~shapely.contains_xy(halls, *(z[:2].T / 2 + q[:2] * C).T); keep[s] = ok; e = np.zeros_like(z); e[:, ok] = np.diff(z[:, ok], axis=1, prepend=0); p[:, s] = e; q[2] = ok.sum()
    if not keep.all(): save(f, dict(A) | dict(k=K.reshape(A["k"].shape).astype(A["k"].dtype), p=split(p[:, keep].astype("<i2").copy()), s=A["s"][:, keep], c=A["c"][:, keep]), m)
    print("far houses:", int((~keep).sum()), "tanks and halls out")

def main():
    out, M = measure(); (OUT / "mongstad.json").write_text(json.dumps(out, separators=(",", ":")) + "\n"); picture(out, M)
    print({k: len(v) for k, v in out.items() if isinstance(v, list)}, (OUT / "mongstad.json").stat().st_size, "bytes")
    T = np.array(out["tanks"]); count = {k: len(v) for k, v in out.items() if isinstance(v, list)}; kinds = [t[0] for t in out["tall"]]
    (HERE.parent / "results" / "mongstad.json").write_text(json.dumps(dict(counts=count, tall={k: kinds.count(k) for k in sorted(set(kinds))}, tank_across_m=[round(2 * float(f(T[:, 2]))) for f in (np.min, np.max)], tank_shell_m=[round(float(f(T[:, 4])), 1) for f in (np.min, np.max)], tallest_m=round(max(t[4] for t in out["tall"]))), indent=1) + "\n")
    if "write" in sys.argv: mend(out, M["halls"])
if __name__ == "__main__": main()
