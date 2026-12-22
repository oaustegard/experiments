"""Railway and light rail: tracks from the map, and the wagons, containers, coaches and platforms that the survey saw on them.
Needs AREA=region and the files of region.py. Writes data/region/rail.bin.gz.

  python3 rail.py build     tracks, stock and masts
  python3 rail.py ground    clears the paving in data/groundA.webp from the yard and the landfill, which are bare ground"""
import io, json, subprocess, sys
import cv2, numpy as np, shapely, shapely.ops
from scipy import ndimage as ni
from shapely.geometry import LineString, Polygon, Point, box
import cells, export, grid
from cells import C, OUT, RAW
from common import HERE
from osm import proj

CORE = (-1500, -1700, 1700, 1500); YARD = box(250, -2000, 1990, -350)
def osm(kind):
    for q in json.load(open(RAW / f"osm_{kind}.json"))["elements"]:
        if "geometry" in q and "tags" in q: yield q["id"], q["tags"], np.column_stack(proj([a["lon"] for a in q["geometry"]], [a["lat"] for a in q["geometry"]]))
def even(c, step):
    """Points at most `step` apart that keep the corners of the line."""
    l = LineString(c).simplify(.06); p = np.array(l.coords); o = [p[0]]
    for a, b in zip(p[:-1], p[1:]):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step))); o += [a + (b - a) * k / n for k in range(1, n + 1)]
    return np.array(o)
def survey(p):
    """Ground and surface at each point, cell by cell; nan where there is no survey."""
    zt, zs = np.full(len(p), np.nan), np.full(len(p), np.nan); key = np.floor(p / C).astype(int)
    for i, j in np.unique(key, axis=0):
        if not (RAW / f"dtm_{i}_{j}.npy").exists(): continue
        k = np.nonzero((key == [i, j]).all(1))[0]; q = p[k]; w = (max(i * C, np.floor(q[:, 0].min()) - 8), max(j * C, np.floor(q[:, 1].min()) - 8), min(i * C + C, np.ceil(q[:, 0].max()) + 8), min(j * C + C, np.ceil(q[:, 1].max()) + 8)); w = tuple(int(v) for v in w)
        for n, o in (("dtm", zt), ("dom", zs)): o[k] = grid.Grid(cells.fill(cells.raw(n, w)), w, 1).at(*q.T)
    return zt, zs

def tracks():
    idx = json.load(open(OUT / "index.json"))["cells"]; ga = cv2.imread(str(OUT.parent / "groundA.webp")); T = []
    for i, t, c in osm("way"):
        r = t.get("railway")
        if r not in ("rail", "light_rail", "tram") or t.get("tunnel") == "yes" or t.get("covered") == "yes" and r != "rail": continue
        m = c.mean(0); inside = CORE[0] < m[0] < CORE[2] and CORE[1] < m[1] < CORE[3]
        if not inside and f"{int(m[0] // C)}_{int(m[1] // C)}" not in idx: continue
        p = even(c, 8); zt, zs = survey(p); br = t.get("bridge") in ("yes", "viaduct")
        if np.isnan(zt).any(): print("no survey", i, r, m.round()); continue
        z = cells.deck(zs, 8) if br else cells.smooth(zt.copy(), 2)
        # rails lie flush in a street or in grass, and on ballast elsewhere
        flush = np.zeros(len(p), bool)
        if r != "rail" and inside:
            u = np.clip((p[:, 0] - CORE[0]).astype(int), 0, 3199), np.clip((CORE[3] - p[:, 1]).astype(int), 0, 3199); q = ga[u[1], u[0]]; flush = (q > 128).any(1)
        T.append(dict(id=i, p=np.column_stack([p, z]), rail=r == "rail", wire=t.get("electrified") == "contact_line", br=br, flush=float(flush.mean()) > .5, freight=t.get("railway:traffic_mode") == "freight", t=t))
    return T

def stock(T):
    """Boxes on the tracks: loads (containers on wagons) and coaches, read from the surface model along each track."""
    W = tuple(int(v) for v in YARD.bounds); d = cells.fill(cells.raw("dtm", W)); H = grid.Grid(np.nan_to_num(cells.raw("dom", W) - d), W, 1)
    roofs = shapely.union_all([Polygon(c) for _, t, c in osm("area") if "building" in t and len(c) > 3 and YARD.contains(Point(c[0]))]).buffer(.5)
    spans = shapely.union_all([LineString(c).buffer(13) for _, t, c in osm("way") if t.get("bridge") and "highway" in t and len(c) > 1 and YARD.intersects(LineString(c))]); shut = roofs.union(spans); L = []
    for k, a in enumerate(T):
        if not a["rail"] or a["br"]: continue
        l = LineString(a["p"][:, :2]); n = int(l.length / .5)
        if n < 24 or not YARD.contains(l): continue
        s = np.arange(n) * .5; q = shapely.get_coordinates(shapely.line_interpolate_point(l, s)); g = np.gradient(q, axis=0); g /= np.hypot(*g.T)[:, None]; nx = np.column_stack([-g[:, 1], g[:, 0]])
        h = np.median([H.at(*(q + nx * o).T) for o in (-.7, 0, .7)], axis=0); bad = shapely.contains_xy(shut, q[:, 0], q[:, 1]); h[bad] = 0
        on = ni.binary_opening(ni.binary_closing(h > 2.1, iterations=1), iterations=4); lab, m = ni.label(on)
        for u in range(1, m + 1):
            r = np.nonzero(lab == u)[0]; L.append(dict(k=k, a=s[r[0]] - .25, b=s[r[-1]] + .25, h=float(np.percentile(h[r], 70)), hs=h[r], freight=a["freight"]))
    return L, H, shut

R = np.random.default_rng(7)
def route(T, a, b):
    """The shortest way along the rails from near a to near b."""
    import networkx as nx
    G = nx.Graph(); key = lambda q: tuple(np.round(q[:2], 1))
    for k, t in enumerate(T):
        if t["rail"]:
            for p, q in zip(t["p"][:-1], t["p"][1:]): G.add_edge(key(p), key(q), w=float(np.hypot(*(p - q)[:2]))); G.nodes[key(p)]["z"], G.nodes[key(q)]["z"] = float(p[2]), float(q[2])
    N = np.array(G.nodes); u, v = [tuple(N[np.hypot(*(N - q).T).argmin()]) for q in (a, b)]; P = nx.shortest_path(G, u, v, "w"); return np.array([[*q, G.nodes[q]["z"]] for q in P])
def blob(p, W): return np.column_stack([W[0] + p[:, 0] + .5, W[3] - p[:, 1] - .5])
def yard_area(): return Polygon([(450 + x / 2, -420 - y / 2) for x, y in ((590, 690), (650, 660), (760, 700), (1000, 820), (1130, 960), (1210, 1090), (1390, 1250), (1640, 1500), (1900, 1690), (1990, 1760), (1400, 1600), (1230, 1530), (930, 1300), (700, 1120), (610, 900))])
def yard(T, L, H, shut):
    """Everything box-shaped in the yard: [x, y, z, heading, length, width, height, kind], kinds as in js/rail.js."""
    O = []; W = H.box; area = yard_area(); Z = lambda x, y: float(ground.at(x, y)[0]); ground = grid.Grid(cells.fill(cells.raw("dtm", tuple(int(v) for v in W))), W, 1); used = []
    for r in L:
        if r["h"] > 5.6: continue
        t = T[r["k"]]; l = LineString(t["p"][:, :2]); n = r["b"] - r["a"]
        if not r["freight"] and n < 10: continue
        a, b = r["a"], r["b"]; used.append(shapely.ops.substring(l, a, b)); m = max(1, round(n / 25.5)) if not r["freight"] else max(1, int(np.ceil(n / 15.2))); g = int(R.integers(0, 256))
        for i in range(m):
            u, v = a + (b - a) * i / m, a + (b - a) * (i + 1) / m; p, q = l.interpolate(u), l.interpolate(v); c = l.interpolate((u + v) / 2); e = np.arctan2(q.y - p.y, q.x - p.x); z = Z(c.x, c.y) + .36
            if r["freight"]:
                O.append([c.x, c.y, z, e, v - u + .9, 2.7, 1.0, 1, 0]); hs = r["hs"]; k = max(1, int(R.random() < .5) + 1) if v - u > 11 else 1; w = (v - u) / k
                for s in range(k): d = -(v - u) / 2 + w * (s + .5); O.append([c.x + np.cos(e) * d, c.y + np.sin(e) * d, z + 1.0, e, w - .35, 2.5, min(3.0, max(2.5, r["h"] - 1.3)), 0, int(R.integers(0, 256))])
            else: O.append([c.x, c.y, z, e, v - u - .5, 2.85, 3.75, 2 if m == 1 else 3 if i in (0, m - 1) else 4, g]); O[-1][3] += np.pi * (i == m - 1 and m > 1)
    # containers and lorries on the ground
    h = H.a.copy(); X, Y = np.meshgrid(W[0] + np.arange(h.shape[1]) + .5, W[3] - np.arange(h.shape[0]) - .5); h[~shapely.contains_xy(area, X, Y) | shapely.contains_xy(shut, X, Y)] = 0
    used += [LineString(t["p"][:, :2]).buffer(2) for t in T if not t["rail"] and len(t["p"]) > 1]
    if used: h[shapely.contains_xy(shapely.union_all(used).buffer(2.3), X, Y)] = 0
    lab, n = ni.label(ni.binary_opening(h > 1.9, np.ones((2, 2)))); loose = 0; lone = []; slant = []
    for i in range(1, n + 1):
        r, c = np.nonzero(lab == i); (cx, cy), (w, l), an = cv2.minAreaRect(np.column_stack([c, r]).astype("f4")); an = np.radians(an)
        if w > l: w, l = l, w
        else: an += np.pi / 2
        w += .9; l += .9; hh = float(np.percentile(h[r, c], 75))
        if l < 4.5 or w > 16 or hh > 9.5 or hh > 6 and w > 7: continue
        if w > 4.6 and len(r) < .72 * w * l: slant.append(i); continue
        if len(r) < .45 * w * l: continue
        if w < 4.6 and 10 < l < 16: lone.append((W[0] + cx, W[3] - cy, -an))
        loose += 1; e = -an; rows = max(1, round(w / 3)); m = max(1, round(l / 13)); ll = min(l / m - .2, 13.6); lay = max(1, round(hh / 2.75)); x, y = W[0] + cx + .5, W[3] - cy - .5
        for j in range(rows):
            for k in range(m):
                for q in range(lay):
                    d, f = (k - (m - 1) / 2) * l / m, (j - (rows - 1) / 2) * min(3., w / rows + .1); px, py = x + np.cos(e) * d - np.sin(e) * f, y + np.sin(e) * d + np.cos(e) * f; O.append([px, py, Z(px, py) + q * 2.65, e, ll, 2.5, 2.6, 0, int(R.integers(0, 256))])
    # rows of trailers parked at a slant touch each other at 1 m: lay single boxes over them, turned like the free-standing ones nearby
    K = np.array(lone)
    for i in slant:
        r, c = np.nonzero(lab == i); x, y = W[0] + c.mean(), W[3] - r.mean(); e = K[np.hypot(K[:, 0] - x, K[:, 1] - y).argsort()[:5], 2]; e = .5 * np.angle(np.exp(2j * e).mean()); r0, c0 = r.min() - 10, c.min() - 10; s = 4
        m = cv2.resize((lab[r0:r.max() + 11, c0:c.max() + 11] == i).astype("f4"), None, fx=s, fy=s, interpolation=cv2.INTER_LINEAR); hh = float(np.percentile(h[r, c], 70)); laid = 0
        kern = lambda a, l, w: (lambda k: k / k.sum())(cv2.fillPoly(np.zeros((61, 61), "f4"), [np.round(cv2.boxPoints(((30, 30), (l * s, w * s), -np.degrees(a)))).astype(int)], 1.))
        for l in (13., 7.):
            Q = [(a, cv2.filter2D(m, -1, kern(a, l, 2.4))) for a in e + np.radians((-9, -6, -3, 0, 3, 6, 9))]
            while True:
                b = max(Q, key=lambda q: q[1].max()); v, u = np.unravel_index(b[1].argmax(), m.shape)
                if b[1][v, u] < .74: break
                px, py = W[0] + c0 + (u + .5) / s, W[3] - r0 - (v + .5) / s; O.append([px, py, Z(px, py), b[0], l, 2.5, min(4., hh), 0, int(R.integers(0, 256))]); laid += 1
                cv2.fillPoly(m, [np.round(cv2.boxPoints(((float(u), float(v)), (l * s + 2, 3. * s), -np.degrees(b[0])))).astype(int)], 0.); Q = [(a, cv2.filter2D(m, -1, kern(a, l, 2.4))) for a, _ in Q]
        loose += laid; print("slanted row:", len(r), "m2,", laid, "boxes at", round(np.degrees(e)), "degrees")
    print(loose, "containers or stacks on the ground;", sum(o[7] == 1 for o in O), "wagons;", sum(o[7] in (2, 3, 4) for o in O), "coaches;", sum(o[7] == 0 for o in O), "containers in all"); return O
def platforms(T):
    """The two canopied platforms outside the station hall: their length from the survey, their width from the tracks beside them."""
    O = []; W = [LineString(t["p"][:, :2]) for t in T if t["rail"]]
    for a, b in (((721.7, -656.7), (785, -715)), ((733.3, -643.3), (796.7, -701.7))):
        a, b = np.array(a), np.array(b); l = np.hypot(*(b - a)); d = (b - a) / l; n = np.array([-d[1], d[0]]); lo, hi = -9., 9.
        for s in np.linspace(4, l - 4, 12):
            c = a + d * s; cut = LineString([c - n * 9, c + n * 9]); u = [(np.array(g.coords[0]) - c) @ n for w in W for g in shapely.get_parts(w.intersection(cut)) if g.geom_type == "Point"]
            lo = max([lo] + [v for v in u if v < 0]); hi = min([hi] + [v for v in u if v > 0])
        c = (a + b) / 2 + n * (lo + hi) / 2; O.append([*c, float(survey(c[None])[0][0]), float(np.arctan2(d[1], d[0])), float(l), float(hi - lo - 3.4), 3.5, 5, 0]); print("platform", np.round(O[-1], 1))
    return O
def masts(T, H, axis, shut):
    """Portals over the tracks: thin things that the survey saw in a row across the yard, and evenly spaced ones where it saw none."""
    h = H.a; thin = (h > .7) & ~ni.binary_opening(h > .7, np.ones((3, 3))); W = H.box; l = LineString(axis[:, :2]); S = np.arange(40, l.length - 30, 1.); best = []
    wired = [(k, LineString(t["p"][:, :2])) for k, t in enumerate(T) if t["rail"] and t["wire"] and not t["br"]]; zone = shapely.union_all([w.buffer(5) for _, w in wired])
    for s in S:
        p, q = (np.array(l.interpolate(v).coords[0]) for v in (s - 6, s + 6)); e0 = np.arctan2(*(q - p)[::-1]) + np.pi / 2; c = (p + q) / 2; o = (0, 0, 0)
        for da in np.radians(np.arange(-12, 13, 3)):
            u = np.arange(-60, 60.1, .7); x, y = c[0] + np.cos(e0 + da) * u, c[1] + np.sin(e0 + da) * u; ok = shapely.contains_xy(zone, x, y); r, k = np.round(H.rc(x, y)).astype(int); hit = np.zeros(len(u), bool)
            for i in (-1, 0, 1): hit |= thin[np.clip(r + i, 0, h.shape[0] - 1), k]
            n = (hit & ok).sum(); o = max(o, (float(n / max(12, ok.sum()) * min(1, ok.sum() / 40)), da, int(n)))
        best.append(o)
    v = np.array([b[0] for b in best]); at = []
    for i in np.argsort(-v):
        if v[i] < .4: break
        if all(abs(S[i] - S[j]) > 32 for j in at): at.append(int(i))
    seen = sorted((float(S[i]), float(best[i][1])) for i in at); full = list(seen); G = [40.] + [s for s, _ in seen] + [l.length - 30]
    for a, b in zip(G[:-1], G[1:]):
        n = int(round((b - a) / 58)); full += [(a + (b - a) * k / n, 0.) for k in range(1, n)]
    P = []
    for s, da in sorted(full):
        p, q = (np.array(l.interpolate(v).coords[0]) for v in (s - 6, s + 6)); e = np.arctan2(*(q - p)[::-1]) + np.pi / 2 + da; c = (p + q) / 2; d = np.array([np.cos(e), np.sin(e)]); cut = LineString([c - d * 75, c + d * 75]); us = []
        for k, w in wired:
            for g in shapely.get_parts(w.intersection(cut)):
                if g.geom_type == "Point": us.append(float((np.array(g.coords[0]) - c) @ d))
        us = sorted(us); grp = []
        for u in us:
            if grp and u - grp[-1][-1] < 13: grp[-1].append(u)
            else: grp.append([u])
        for g in grp:
            a, b = c + d * (g[0] - 3.1), c + d * (g[-1] + 3.1)
            if shut.intersects(LineString([a, b])): continue
            P.append([*a, *b])
    print(len(seen), "portals seen,", len(P), "in all"); return P, len(seen)

def build():
    T = tracks(); L, H, shut = stock(T); O = yard(T, L, H, shut); O += platforms(T); ax = route(T, (690, -640), (1752, -1543)); print("train route", len(ax), round(LineString(ax[:, :2]).length), "m, from", ax[0].round(1), "to", ax[-1].round(1)); P, seen = masts(T, H, ax, shut)
    way = LineString(ax[:, :2]).buffer(1.9); n0 = len(O); O = [o for o in O if o[7] == 5 or not way.contains(Point(o[0], o[1]))]; print(n0 - len(O), "boxes stood in the train's way")
    if len(sys.argv) > 2:
        S = 3; w = (450, -1300, 1500, -420); im = np.clip(H.window(*w)[0] / 9 * 160, 0, 160).astype("u1"); im = cv2.resize(cv2.cvtColor(im, cv2.COLOR_GRAY2BGR), None, fx=S, fy=S, interpolation=cv2.INTER_NEAREST); px = lambda x, y: (int((x - w[0]) * S), int((w[3] - y) * S))
        for t in T: cv2.polylines(im, [np.array([px(*q[:2]) for q in t["p"]])], False, (90, 90, 60), 1)
        for o in O: c, s = np.cos(o[3]), np.sin(o[3]); cv2.polylines(im, [np.array([px(o[0] + c * a * o[4] / 2 - s * b * o[5] / 2, o[1] + s * a * o[4] / 2 + c * b * o[5] / 2) for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))])], True, {0: (0, 160, 255), 1: (0, 80, 160)}.get(o[7], (0, 255, 0)), 1)
        for p in P: cv2.line(im, px(*p[:2]), px(*p[2:]), (255, 0, 255), 2)
        cv2.polylines(im, [np.array([px(*q[:2]) for q in ax])], False, (255, 255, 0), 1); cv2.imwrite(sys.argv[2], im)
    p = np.vstack([t["p"] for t in T]).astype("f4"); n = np.array([len(t["p"]) for t in T], "u2"); f = np.array([t["rail"] | t["wire"] << 1 | t["br"] << 2 | t["flush"] << 3 for t in T], "u1")
    zt = survey(np.array(P).reshape(-1, 2))[0].reshape(-1, 2); export.pack("rail", dict(p=p, n=n, f=f, box=np.array(O, "f4"), mast=np.column_stack([P, zt]).astype("f4"), route=ax.astype("f4")), dict(seen=seen))
    json.dump(dict(note="made by pipeline/rail.py", track_km=round(sum(LineString(t["p"][:, :2]).length for t in T) / 1000, 1), wagons=sum(o[7] == 1 for o in O), coaches=sum(o[7] in (2, 3, 4) for o in O), containers=sum(o[7] == 0 for o in O), platforms=sum(o[7] == 5 for o in O), portals_seen=seen, portals=len(P)), open(HERE.parent / "results/rail.json", "w"), indent=1)
def ground():
    """The yard and the landfill beside the lake have no paving slabs: leave them bare, so that they take the colour of the satellite picture. Runs once."""
    p = OUT.parent / "groundA.webp"; a = cv2.imread(str(p)); tr = shapely.union_all([LineString(t["p"][:, :2]).buffer(14) for t in tracks() if t["rail"]]); fill = shapely.union_all([Polygon(c).buffer(0) for _, t, c in osm("area") if t.get("landuse") in ("brownfield", "construction", "railway") and len(c) > 3])
    z = tr.union(yard_area().buffer(6)).buffer(10).buffer(-12).union(Polygon([(1040, -1270), (1150, -1175), (1500, -1260), (1690, -1500), (1690, -1690), (1560, -1500), (1430, -1330), (1200, -1330)])).union(fill.intersection(box(*CORE)))
    from rasterio import features; from rasterio.transform import from_origin
    m = features.rasterize([z], a.shape[:2], transform=from_origin(CORE[0], CORE[3], 1, 1)).astype(bool); print("bare", int(m.sum()), "m2; paved before", int((a[..., 1][m] > 128).sum()))
    if (a[..., 1][m] > 128).mean() < .02: print("already done"); return
    d = np.clip(128 - cv2.distanceTransform(m.astype("u1"), cv2.DIST_L2, 5) * 24, 76, 255); a[..., 1] = np.where(m, np.minimum(a[..., 1], d), a[..., 1]).astype("u1")
    cv2.imwrite(str(p), a, [cv2.IMWRITE_WEBP_QUALITY, 90]); print(p.name, p.stat().st_size)
if __name__ == "__main__" and sys.argv[1] in ("build", "ground"): globals()[sys.argv[1]]()
