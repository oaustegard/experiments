"""A way to every home on Flatøy. Run it with AREA=flatoy after export.py, underpass.py and wideroe.py, and before past.py.
OpenStreetMap has the roads, but not every drive and only some of the footpaths that lead to the cabins. For each home (a dwelling, a cabin or another building of use in the building register, not garages, sheds and boathouses) that stands more than 6 m
from road surface joined to the rest, this finds the easiest way over the ground to the nearest road. It favours the footpaths and tracks on Kartverket's map and in OpenStreetMap, so a cabin
gets the path that leads to it today, and a house with an unmapped drive gets a short, guessed one.
Writes drives.json (the homes, as numbers of buildings on the page, and the ways found), draws the ways into groundA.webp and groundB.webp as gravel, and moves trees off them in trees.bin.gz.
Needs work/region/features.pkl (cells.py features) and the files as the scripts before it left them: it stops if the ways are there already. past.py calls join_homes() for each earlier year."""
import json, os, pickle, sys, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np, shapely
from scipy import ndimage as ni, sparse
from scipy.sparse.csgraph import dijkstra
from shapely.geometry import LineString
from common import *
X0, Y1, N = CORE[0], CORE[3], 3200; GAP = 6; HALF = 1.2; FILE = HERE / "drives.json"
SEEN = (0, 0, 2000, 2480)      # the part of CORE with the island: columns and rows of the 1 m pictures, from the north-west corner
small = lambda m, k=.3: cv2.resize(m.astype("f4"), (N // 2, N // 2), interpolation=cv2.INTER_AREA) > k
disk = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
at = lambda p: ((Y1 - np.asarray(p)[:, 1]).astype(int).clip(0, N - 1), (np.asarray(p)[:, 0] - X0).astype(int).clip(0, N - 1))
def fill(gs, grow=0.):
    m = np.zeros((N, N), "u1")
    for g in gs:
        g = g.buffer(grow) if grow else g
        for q in getattr(g, "geoms", [g]):
            if q.geom_type == "Polygon" and not q.is_empty: c = np.asarray(q.exterior.coords); cv2.fillPoly(m, [np.round(np.column_stack([c[:, 0] - X0, Y1 - c[:, 1]]) * 16 - 8).astype(int)], 1, shift=4)
    return m > 0
def island(land): lab, _ = ni.label(land); return lab == lab[int(Y1 - 15900), int(-2300 - X0)]
def joined(road, isle):
    """The largest connected piece of road surface on the island. Gaps of a few metres, as where one road passes under another, do not count."""
    m = road & (cv2.dilate(isle.astype("u1"), disk(2)) > 0); lab, n = ni.label(cv2.morphologyEx(m.astype("u1"), cv2.MORPH_CLOSE, disk(2)), np.ones((3, 3))); return m & (lab == 1 + int(np.argmax(ni.sum(m, lab, range(1, n + 1)))))
def gaps(homes, road):
    d = cv2.distanceTransform((~road).astype("u1"), cv2.DIST_L2, 5); return np.array([d[at(np.vstack([q.exterior.segmentize(1).coords for q in getattr(g, "geoms", [g])]))].min() for g in homes])

def join_homes(z, land, road, homes, walls, ways, keep_off=None):
    """Ways from the homes that have none to the joined road surface, as lines. `z` heights on the 2 m grid, `road` the road surface on the 1 m grid, `walls` what cannot be crossed,
    `ways` (mask, how much easier) for ground where a road or path runs today, `keep_off` road surface that nobody turns onto."""
    isle = island(land); net = joined(road, isle); need = [g for g, d in zip(homes, gaps(homes, net)) if d > GAP]
    if not need: return []
    c0, r0, c1, r1 = [v // 2 for v in SEEN]; cut = np.s_[r0:r1, c0:c1]; gy, gx = np.gradient(ni.gaussian_filter(z.astype("f8"), 1.5), 2.); steep = (np.hypot(gx, gy) * 9) ** 2; cost = 1 + np.minimum(steep, 80)
    for m, k in ways: m = small(m, .2); cost[m] = np.minimum(cost[m], (1 + np.minimum(steep[m], 8)) * k)
    cost[small(walls)] += 300; cost[small(~land)] = 1e5; cost = cost[cut]; n, w = cost.shape; ids = np.arange(n * w).reshape(n, w); start = net if keep_off is None else net & ~keep_off; start = ids[small(start)[cut]]; e = []
    for u, v, d in ((np.s_[:, :-1], np.s_[:, 1:], 2), (np.s_[:-1], np.s_[1:], 2), (np.s_[:-1, :-1], np.s_[1:, 1:], 8 ** .5), (np.s_[:-1, 1:], np.s_[1:, :-1], 8 ** .5)): e.append((ids[u].ravel(), ids[v].ravel(), ((cost[u] + cost[v]) / 2 * d).ravel()))
    u, v, d = (np.concatenate(c) for c in zip(*e)); far, back, _ = dijkstra(sparse.csr_matrix((d, (u, v)), (n * w, n * w)), directed=False, indices=start, return_predecessors=True, min_only=True)
    links = defaultdict(set); wall = small(walls)[cut]; lost = []
    for g in need:      # from the ground beside the home that is easiest to reach
        ring = (small(fill([g], 3.6), .2)[cut]) & ~wall; k = ids[ring]
        if not len(k) or far[k].min() > 5e4: lost.append([round(v) for v in g.centroid.coords[0]]); continue
        i = int(k[far[k].argmin()])
        while back[i] >= 0: links[i].add(int(back[i])); links[int(back[i])].add(i); i = int(back[i])
    if lost: print("   homes that no way reaches:", lost)
    P = lambda i: (X0 + (i % w + c0) * 2 + 1., Y1 - (i // w + r0) * 2 - 1.); ends = [i for i, q in links.items() if len(q) != 2]; done = set(); out = []
    for a in ends:
        for b in links[a]:
            if (a, b) in done: continue
            q = [a, b]
            while len(links[q[-1]]) == 2: q.append(next(i for i in links[q[-1]] if i != q[-2]))
            done |= {(q[0], q[1]), (q[-1], q[-2])}; p = np.array([P(i) for i in q]); s = np.column_stack([ni.gaussian_filter1d(p[:, k], 2.2, mode="nearest") for k in (0, 1)]); s[[0, -1]] = p[[0, -1]]; out.append(LineString(s).simplify(.12))
    return out
def paint(lines, half=HALF):
    """Distance field of the ways, as in the ground pictures: 128 at the edge, 24 levels a metre."""
    m = np.zeros((N * 2, N * 2), "u1")
    for g in lines: c = np.array(g.coords); cv2.polylines(m, [np.round(np.column_stack([c[:, 0] - X0, Y1 - c[:, 1]]) * 32 - 8).astype(int)], False, 1, 1, shift=4)
    return np.clip(128 + (half - cv2.resize(cv2.distanceTransform(1 - m, cv2.DIST_L2, 5), (N, N), interpolation=cv2.INTER_AREA) / 2) * 24, 0, 255).astype("u1")
def easy():
    """Footpaths and tracks of today: the dotted lines of Kartverket's map, and the lines in OpenStreetMap."""
    f = RAW / "paths.png"; box_, px, t = (X0, 14760, X0 + 2000, Y1), .4, 400
    if not f.exists():
        def one(a):
            x, y = a; u = f"https://wms.geonorge.no/skwms1/wms.topo?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=traktorveg_sti&STYLES=&CRS=EPSG:25832&BBOX={ORIGIN[0] + x},{ORIGIN[1] + y},{ORIGIN[0] + x + t},{ORIGIN[1] + y + t}&WIDTH=1000&HEIGHT=1000&FORMAT=image/png&TRANSPARENT=TRUE"
            im = cv2.imdecode(np.frombuffer(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60).read(), "u1"), -1); assert im is not None and im.shape == (1000, 1000, 4), "not the map that was expected"; return a, im[..., 3]
        M = np.zeros((6000, 5000), "u1")
        with ThreadPoolExecutor(4) as ex:
            for (x, y), im in ex.map(one, [(x, y) for x in range(box_[0], box_[2], t) for y in range(box_[1], box_[3], t)]): r, c = round((Y1 - y - t) / px), round((x - X0) / px); M[r:r + 1000, c:c + 1000] = im
        f.parent.mkdir(parents=True, exist_ok=True); cv2.imwrite(str(f), M)
    M = cv2.imread(str(f), 0) > 60; dots = np.zeros((N, N), bool); r, c = np.nonzero(M); dots[(r * px).astype(int), (c * px).astype(int)] = True
    F = pickle.load(open(ROOT / "work" / "region" / "features.pkl", "rb"))["road"]; L = [LineString(np.asarray(c)[:, :2]) for t_, c, *_ in F if t_.get("highway") in ("path", "footway", "track", "steps", "bridleway") and len(c) > 1]
    return [(fill([g.buffer(1.5) for g in L]), .6), (cv2.dilate(dots.astype("u1"), disk(1)) > 0, .3)]
def homes(feet, isle):
    """The buildings on the island that need a road: dwellings and cabins in the register, type 111 to 169; schools, shops, works and farm buildings over 40 m2; and one of 115 m2 that the register
    does not have, at a path by Eidavågen. Not garages, sheds and boathouses, types 181 to 189."""
    import past_sources as ps
    c = np.array([g.centroid.coords[0] for g in feet]); tree = shapely.STRtree(feet); E = [(p, g("bygningstype")) for p, g in ps.records(ps.fetch("MatrikkelenBygning", "Alver"), "Bygning")]; pt = shapely.points([e[0] for e in E]); i, j = tree.query(pt, predicate="dwithin", distance=8); d = shapely.distance(pt[i], np.array(feet, object)[j]); far = shapely.distance(pt[i], shapely.points(c[j])); kind, used = {}, set()
    for k in np.lexsort((far, d)):
        if i[k] not in used and j[k] not in kind: kind[int(j[k])] = E[i[k]][1]; used.add(i[k])
    near = cv2.dilate(isle.astype("u1"), disk(6)) > 0; r, q = at(c); inside = near[r, q] & (c[:, 0] > X0) & (c[:, 0] < CORE[2]) & (c[:, 1] > CORE[1]) & (c[:, 1] < Y1); return [k for k in range(len(feet)) if inside[k] and ("110" < kind.get(k, "") < "170" or feet[k].area > (40 if k in kind and kind[k][:2] != "18" else 60 if k not in kind else 1e9))]

if __name__ == "__main__":
    import past, export
    GA, GB = (cv2.imread(str(OUT / f"ground{k}.webp")) for k in "AB"); A, M = past.unpack(OUT / "trees.bin.gz"); assert not M.get("ways"), "the ways are drawn already"; assert not M.get("species"), "needs trees.bin.gz as export.py wrote it"
    isle = island(past.LAND); feet = past.footprints(); own = homes(feet, isle); road = GA[..., 2] > 118; trunk = past.raster([LineString(np.asarray(c)[:, :2]).buffer(9) for t, c, *_ in pickle.load(open(ROOT / "work" / "region" / "features.pkl", "rb"))["road"] if t.get("highway") in ("trunk", "trunk_link")]); H = [feet[k] for k in own]; ways = easy(); before = gaps(H, joined(road, isle))
    lines = join_homes(past.Z, past.LAND, road, H, past.SOLID | fill(feet, .6), ways, trunk); d = paint(lines); after = gaps(H, joined(road | (d > 118), isle)); L = np.array([g.length for g in lines])
    print(len(own), "homes; farther than", GAP, "m from a road:", int((before > GAP).sum()), "->", int((after > GAP).sum()), "farthest", before.max().round(), "->", after.max().round(1), "|", len(lines), "ways,", round(L.sum()), "m")
    FILE.write_text(json.dumps(dict(about="Written by drives.py. homes: buildings on Flatøy (numbers as in past.json) that need a road, which leaves out garages, sheds and boathouses. ways: drives and footpaths to those of them that OpenStreetMap shows no road to.", homes=own, ways=[np.round(np.array(g.coords), 1).tolist() for g in lines]), separators=(",", ":"), ensure_ascii=False).replace("]],", "]],\n") + "\n")
    GB[..., 2] = np.where((d > 100) & (GA[..., 2] < 118), 64, GB[..., 2]); GA[..., 2] = np.maximum(GA[..., 2], d); GA[..., 0] = np.minimum(GA[..., 0], 255 - d)      # a quarter in this channel marks gravel; the page draws setts from a half
    for n, im in (("groundA", GA), ("groundB", GB)): cv2.imwrite(str(OUT / f"{n}.webp"), im, [cv2.IMWRITE_WEBP_QUALITY, 90]); print(n, round((OUT / f"{n}.webp").stat().st_size / 1e3), "kB")
    t = past.join(A["t"], "<i2").reshape(6, -1).copy(); x, y = t[0] / 10 + M["origin"][0], t[1] / 10 + M["origin"][1]; S = shapely.STRtree(lines); p = shapely.points(x, y); k, j = S.query_nearest(p, max_distance=HALF + .8, all_matches=False); moved = 0
    for i, g in zip(k, (lines[q] for q in j)):      # a tree on a way goes to the side it stands on
        s = g.interpolate(g.project(p[i])); v = np.array([x[i] - s.x, y[i] - s.y]); r = np.hypot(*v); v = v / r if r > .05 else np.array([1., 0]); q = np.array([s.x, s.y]) + v * (HALF + 1.); t[0, i], t[1, i] = np.round((q - M["origin"]) * 10); t[2, i] = round(float(past.height(past.Z, *q)[0]) * 20); moved += 1
    A["t"] = export.split(t.ravel()).reshape(A["t"].shape); export.OUT = OUT; export.pack("trees", A, M | dict(ways=True)); print("trees moved", moved)
