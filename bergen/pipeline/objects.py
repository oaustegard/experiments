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
    # trees: smoothed canopy maxima where the surface is rough
    can = np.where(lm & ~bl & ~pm, np.clip(nd, 0, 35), 0).astype("f4")
    rough = np.sqrt(np.maximum(cv2.blur(can * can, (7, 7)) - cv2.blur(can, (7, 7)) ** 2, 0))
    s2 = np.load(RAW / "s2.npy").astype("f4"); ndv = (s2[..., 3] - s2[..., 0]) / (s2[..., 3] + s2[..., 0] + 1); r0 = (FAR[3]-CORE[3])//10; c0 = (CORE[0]-FAR[0])//10
    ndv = cv2.resize(ndv[r0:r0+320, c0:c0+320], (W // 2, H // 2), interpolation=cv2.INTER_LINEAR)
    half = lambda a: cv2.resize(a.astype("f4"), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    ch = half(can); rg = half(rough); sm = ni.gaussian_filter(ch, 1.6)
    mx = ni.maximum_filter(sm, 7); pk = (sm == mx) & (sm > 2.2) & (rg > .18) & (ndv > .25)
    r, c = np.nonzero(pk); x = CORE[0] + (c + .5) * .5; y = CORE[3] - (r + .5) * .5; h = ni.maximum_filter(ch, 5)[r, c]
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
    k = ~dead; O["trees"] = np.column_stack([x, y, h, rad, ndv[r, c]])[k]
    pickle.dump(O, open(WORK / "objects.pkl", "wb"))
    for q in O: print(q, len(O[q]))
    print("ships >30 m"); [print([round(float(v), 2) for v in b]) for b in sorted(O["boats"], key=lambda b: -b[2]) if b[2] > 30]
    print("boats by length", np.histogram([b[2] for b in O["boats"]], [3, 6, 9, 12, 16, 20, 30, 60, 400]))
if __name__ == "__main__": main()
