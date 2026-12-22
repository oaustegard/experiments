"""Things the 2023 survey saw standing around: trees, parked cars, boats. Writes work/objects.pkl."""
import json, pickle
import numpy as np, cv2, shapely
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as ni
from shapely.geometry import LineString, Point, box
from shapely.ops import unary_union
import grid, osm, ground, spans
from common import *

def comps(m, z, minpx, B=CORE):
    """Connected components with a minimum-area rectangle: x, y, length, width, heading, height, fill."""
    lab, n = ni.label(m); sl = ni.find_objects(lab); out = []
    for i, s in enumerate(sl):
        k = lab[s] == i + 1; a = int(k.sum())
        if a < minpx: continue
        r, c = np.nonzero(k); p = np.column_stack([B[0] + (c + s[1].start + .5) * .25, B[3] - (r + s[0].start + .5) * .25]).astype("f4")
        (cx, cy), (w, h), ang = cv2.minAreaRect(p); w += .25; h += .25
        if w < h: w, h, ang = h, w, ang + 90
        out.append((cx, cy, w, h, np.radians(ang), float(np.percentile(z[s][k], 90)), a * .0625 / (w * h)))
    return out

def afloat(g, B):
    """Boats for an area where the sea is poorly surveyed: small things that stand up from the water around them, near a pier or alone."""
    a = np.nan_to_num(np.array(g.a, "f4"), nan=-1); tr = from_origin(B[0], B[3], .25, .25); b = box(*B); R = lambda gs: features.rasterize([q for q in gs if b.intersects(q)] or [Point(B[0] - 9, B[1] - 9).buffer(1)], a.shape, transform=tr).astype(bool)
    land = R([pickle.load(open(WORK / "land.pkl", "rb"))]); pl = [LineString(c) for _, t, c in osm.lines("way") if t.get("man_made") == "pier"]; pier = R([l.buffer(1.1) for l in pl] + [q for _, t, q in osm.areas("area") if t.get("man_made") == "pier"]); near = R([l.buffer(26) for l in pl])
    house = R([q["poly"].buffer(1) for q in pickle.load(open(WORK / "buildings.pkl", "rb"))]); off = R([spans.clear(12)])
    top = a - cv2.morphologyEx(a, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (29, 29))); d = cv2.distanceTransform((~land).astype("u1"), cv2.DIST_L2, 5) * .25; lap = np.abs(cv2.Laplacian(a, cv2.CV_32F)); rough = cv2.blur(lap, (5, 5)); choppy = cv2.blur((lap > .12).astype("f4"), (161, 161)) > .2     # patches of open water that are nothing but noise
    m = (top > .45) & ~land & ~pier & ~house & ~off & (d > 1.2) & (rough > .02) & (near | (d > 3) & (d < 130) & ~choppy)
    m = cv2.morphologyEx(m.astype("u1"), cv2.MORPH_OPEN, np.ones((4, 4), "u1")).astype(bool)
    return [(*c[:5], c[5] + .9, c[6]) for c in comps(m, a, 60, B) if 3.8 < c[2] < 30 and 1.4 < c[3] < 8 and 1.6 < c[2] / c[3] < 5.5 and c[6] > .55 and c[5] < .6 * c[2]]

def trees(can, B):
    """x, y, height, crown radius and vegetation index: smoothed maxima of the canopy `can`, a 25 cm raster over B, where the surface is rough."""
    H, W = can.shape
    rough = np.sqrt(np.maximum(cv2.blur(can * can, (7, 7)) - cv2.blur(can, (7, 7)) ** 2, 0))
    s2 = np.load(RAW / "s2.npy").astype("f4"); ndv = (s2[..., 3] - s2[..., 0]) / (s2[..., 3] + s2[..., 0] + 1); r0 = (FAR[3]-B[3])//10; c0 = (B[0]-FAR[0])//10
    ndv = cv2.resize(ndv[r0:r0+H//40, c0:c0+W//40], (W // 2, H // 2), interpolation=cv2.INTER_LINEAR)
    half = lambda a: cv2.resize(a.astype("f4"), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    ch = half(can); rg = half(rough); sm = ni.gaussian_filter(ch, 1.6)
    mx = ni.maximum_filter(sm, 7); pk = (sm == mx) & (sm > (2.2 if AREA == "bergen" else 1.5))      # Flatøy has many young trees & (rg > .18) & (ndv > .25)
    r, c = np.nonzero(pk); x = B[0] + (c + .5) * .5; y = B[3] - (r + .5) * .5; h = ni.maximum_filter(ch, 5)[r, c]
    # crown radius: mean of the canopy extent around the peak
    ext = cv2.distanceTransform((sm > 1.8).astype("u1"), cv2.DIST_L2, 5)[r, c] * .5
    rad = np.clip(np.where(ext > 1.2, np.minimum(ext + .8, .42 * h), .25 * h), 1.0, 7.5)
    # thin out: keep the tallest where crowns overlap heavily
    from scipy.spatial import cKDTree
    o = np.argsort(-h); T = cKDTree(np.column_stack([x, y])); dead = np.zeros(len(x), bool)
    for i in o:
        if dead[i]: continue
        for j in T.query_ball_point((x[i], y[i]), max(1.6, .62 * rad[i])):
            if j != i and h[j] <= h[i]: dead[j] = True
    return np.column_stack([x, y, h, rad, ndv[r, c]])[~dead]

POLE = (-3612.05, 17108.75)      # the flagpole on the summit of Håøy, as the survey shows it
def hill():
    """Trees on the part of Håøy outside CORE."""
    a = np.nan_to_num(np.array(grid.load("domh025").a)); H, W = a.shape; m = np.load(WORK / "mid_height1.npy", mmap_mode="r")[MID[3] - HILL[3]:MID[3] - HILL[1], HILL[0] - MID[0]:HILL[2] - MID[0]]
    can = a - cv2.resize(np.array(m), (W, H), interpolation=cv2.INTER_LINEAR); tr = from_origin(HILL[0], HILL[3], .25, .25); b = box(*HILL); R = lambda gs: features.rasterize([g for g in gs if b.intersects(g)] or [Point(HILL[0] - 9, HILL[1] - 9).buffer(1)], (H, W), transform=tr).astype(bool)
    wires = R([LineString(c).buffer(14 if t["power"] == "line" else 5) for _, t, c in osm.lines("way") if t.get("power") in ("line", "minor_line")]); can = np.where(wires, cv2.morphologyEx(np.clip(can, -1, 60).astype("f4"), cv2.MORPH_OPEN, np.ones((5, 5), "u1")), can)
    off = R([q["poly"].buffer(.7) for q in pickle.load(open(WORK / "buildings.pkl", "rb"))] + [Point(*POLE).buffer(2.5)]) | ~R([pickle.load(open(WORK / "land.pkl", "rb"))])
    t = trees(np.where(off, 0, np.clip(can, 0, 35)).astype("f4"), HILL); return t[(t[:, 0] < CORE[0]) | (t[:, 1] > CORE[3])]
def shrubs():
    """Juniper and heather around the summit: x, y, height, radius of everything between half a metre and the shortest tree."""
    a, _ = grid.load("domh025").window(*TOP); a = np.nan_to_num(np.array(a)); g = cv2.resize(np.array(grid.load("dtmt05").a), a.shape[::-1], interpolation=cv2.INTER_LINEAR); c = cv2.GaussianBlur(np.clip(a - g, 0, 3), (0, 0), 1.3)
    pk = (c == ni.maximum_filter(c, 5)) & (c > .5) & (c < 1.5); r, q = np.nonzero(pk); x, y, h = TOP[0] + (q + .5) * .25, TOP[3] - (r + .5) * .25, c[r, q] * 1.15
    ext = cv2.distanceTransform((c > .38).astype("u1"), cv2.DIST_L2, 5)[r, q] * .25; k = (np.hypot(x - POLE[0], y - POLE[1]) > 1.2) & (np.hypot(x + 3610.62, y - 17112.88) > 1) & (np.hypot(x + 3608.45, y - 17111.6) > .9)
    return np.column_stack([x, y, h, np.clip(ext + .35, .5, 1.6)])[k]

def main():
    dom = np.nan_to_num(np.array(grid.load("dom025").a)); H, W = dom.shape
    dtm = cv2.resize(np.load(WORK / "core_height1.npy"), (W, H), interpolation=cv2.INTER_LINEAR)
    tr = from_origin(CORE[0], CORE[3], .25, .25)
    land = pickle.load(open(WORK / "land.pkl", "rb")).intersection(box(*CORE))
    lm = features.rasterize([land], (H, W), transform=tr).astype(bool)
    B = pickle.load(open(WORK / "buildings.pkl", "rb"))
    bl = features.rasterize([b["poly"].buffer(.7) for b in B if b["fine"]], (H, W), transform=tr).astype(bool)
    nd = np.where(lm, dom - dtm, dom)
    O = {}
    # boats and ships
    lakes = features.rasterize([g for g, _ in pickle.load(open(WORK / "lakes.pkl", "rb"))], (H, W), transform=tr).astype(bool)
    sea = ~cv2.dilate(lm.astype("u1"), np.ones((5, 5), "u1")).astype(bool) & (dom < 90)
    if AREA == "bergen": sea[: 1000 * 4 // 4, : 900 * 4] = False   # survey edge: noise outside its boundary
    piers = [g for _, t, g in osm.areas("area") if t.get("man_made") in ("pier", "bridge", "breakwater")] + [LineString(c).buffer(2) for _, t, c in osm.lines("way") if t.get("man_made") == "pier" or t.get("bridge") == "yes"]
    pm = features.rasterize([p.buffer(.6) for p in piers if box(*CORE).intersects(p)], (H, W), transform=tr).astype(bool)
    if AREA != "bergen":
        # nothing under or beside the big bridges
        B2 = [LineString(c).buffer(max(ground.WID.get(t.get("highway"), 3) / 2, 1) + 2.5) for _, t, c in osm.lines("way") if t.get("bridge") == "yes" and t.get("highway") != "proposed"] + [spans.clear(1.5)]
        pm |= features.rasterize([p for p in B2 if box(*CORE).intersects(p)], (H, W), transform=tr).astype(bool); lm &= ~pm
        wires = features.rasterize([LineString(c).buffer(14 if t["power"] == "line" else 5) for _, t, c in osm.lines("way") if t.get("power") in ("line", "minor_line") and box(*CORE).intersects(LineString(c))], (H, W), transform=tr).astype(bool)
        nd = np.where(wires, cv2.morphologyEx(np.clip(nd, -1, 60).astype("f4"), cv2.MORPH_OPEN, np.ones((5, 5), "u1")), nd)
        O["boats"] = afloat(grid.load("dom025"), CORE) + [b for b in afloat(grid.load("domm025"), MARINA) if b[0] < CORE[0]]
    else:
        bo = comps(cv2.morphologyEx((sea & (dom > .55) & ~pm & ~bl).astype("u1"), cv2.MORPH_OPEN, np.ones((3, 3), "u1")).astype(bool), dom, 40)
        O["boats"] = [b for b in bo if 3.5 < b[2]]
    # cars
    roadm = {k: [] for k in ("main", "side")}
    for e, t, c, h in ground.roads():
        if h in ground.WID and t.get("bridge") != "yes": roadm["main" if h in ("motorway", "trunk", "trunk_link", "primary", "secondary", "tertiary", "busway") else "side"].append(LineString(c).buffer((ground.WID[h] + (3 if h not in ("motorway", "trunk") else 0)) / 2))
    park = [g for _, t, g in osm.areas("area") if t.get("amenity") == "parking" and t.get("parking") in (None, "surface", "street_side")]
    R = lambda gs: features.rasterize([g for g in gs if box(*CORE).intersects(g)], (H, W), transform=tr).astype(bool)
    main_, side = R(roadm["main"]), R(roadm["side"] + [p.buffer(1) for p in park])
    cm = lm & ~bl & (nd > .75) & (nd < 2.3)
    cm = cv2.morphologyEx(cm.astype("u1"), cv2.MORPH_OPEN, np.ones((3, 3), "u1")).astype(bool)
    cars = [c for c in comps(cm, nd, 40) if 3.0 < c[2] < 6.4 and 1.35 < c[3] < 2.7 and c[6] > .62]
    ix = lambda c: (int((CORE[3] - c[1]) * 4), int((c[0] - CORE[0]) * 4))
    O["cars"] = [c for c in cars if side[ix(c)] and not main_[ix(c)]]
    O["cars_other"] = [c for c in cars if not side[ix(c)] and not main_[ix(c)]]
    O["trees"] = trees(np.where(lm & ~bl & ~pm & ~(main_ | side if AREA != "bergen" else False), np.clip(nd, 0, 35), 0).astype("f4"), CORE)
    if AREA == "flatoy":
        a = hill(); O["trees"] = np.vstack([O["trees"], a]); O["shrubs"] = shrubs()
        import woods; t = O["trees"]; O["kind"] = woods.kinds(t[:, 0], t[:, 1], t[:, 2])
    pickle.dump(O, open(WORK / "objects.pkl", "wb"))
    for q in O: print(q, len(O[q]))
    if "kind" in O: print("leafy, spruce, pine", np.bincount(O["kind"]))
    print("ships >30 m"); [print([round(float(v), 2) for v in b]) for b in sorted(O["boats"], key=lambda b: -b[2]) if b[2] > 30]
    print("boats by length", np.histogram([b[2] for b in O["boats"]], [3, 6, 9, 12, 16, 20, 30, 60, 400]))
if __name__ == "__main__": main()
