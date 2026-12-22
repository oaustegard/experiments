"""Moving things need tracks: buses (Entur patterns), light rail, funicular, cable car, ferry, cars, walkers. work/routes.json"""
import json, pickle, urllib.request
import numpy as np, shapely
from shapely.geometry import LineString, Point, box
from shapely.ops import linemerge, unary_union
import grid, osm, ground, spans
from common import *

def entur():
    p = RAW / "entur.json"
    if not p.exists():
        q = """{ quaysByBbox(minimumLatitude:60.3945,minimumLongitude:5.317,maximumLatitude:60.4005,maximumLongitude:5.3285){name latitude
          estimatedCalls(numberOfDepartures:60,timeRange:28800){destinationDisplay{frontText} serviceJourney{line{publicCode transportMode} journeyPattern{pointsOnLink{length points}}}}}}"""
        r = urllib.request.Request("https://api.entur.io/journey-planner/v3/graphql", json.dumps({"query": q}).encode(), {"Content-Type": "application/json", "ET-Client-Name": "generic-cityviewer"})
        p.write_bytes(urllib.request.urlopen(r, timeout=60).read())
    return json.loads(p.read_text())
def decode(s):
    out, i, la, lo = [], 0, 0, 0
    while i < len(s):
        for k in (0, 1):
            sh = v = 0
            while True:
                b = ord(s[i]) - 63; i += 1; v |= (b & 31) << sh; sh += 5
                if b < 32: break
            d = ~(v >> 1) if v & 1 else v >> 1
            if k == 0: la += d
            else: lo += d
        out.append((lo / 1e5, la / 1e5))
    return out
H1 = grid.Grid(np.load(WORK / "core_height1.npy"), CORE, 1); HM = grid.Grid(np.load(WORK / "mid_height1.npy"), MID, 1); DOM = grid.load("dom025")
def zed(xy):
    return np.where((xy[:, 0] > CORE[0]+1) & (xy[:, 0] < CORE[2]-1) & (xy[:, 1] > CORE[1]+1) & (xy[:, 1] < CORE[3]-1), H1.at(xy[:, 0], xy[:, 1]), HM.at(xy[:, 0], xy[:, 1]))
def resample(c, step):
    l = LineString(c); n = max(2, int(round(l.length / step)) + 1)
    return np.array([l.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n)])
def smooth(a, k):
    p = np.pad(a, ((k, k), (0, 0)), mode="edge"); w = np.hanning(2 * k + 3)[1:-1]; w /= w.sum()
    return np.column_stack([np.convolve(p[:, i], w, "valid") for i in range(a.shape[1])])

def bridges():
    out = []
    for e, t, c in osm.lines("way"):
        if e["id"] in spans.WAYS or AREA != "bergen" and t.get("highway") == "proposed" or t.get("bridge") not in ("yes", "viaduct", "cantilever") or not ("highway" in t or t.get("railway") in ("rail", "light_rail", "tram")): continue
        g = LineString(c)
        if not box(*CORE).contains(g) or g.length < 6: continue
        w = ground.WID.get(t.get("highway"), ground.FOOT.get(t.get("highway"), 3.5))
        try: w = max(w, float(t.get("lanes", 0)) * 3.4)
        except ValueError: pass
        p = resample(c, 4); d = np.gradient(p, axis=0); n = np.column_stack([-d[:, 1], d[:, 0]]) / np.linalg.norm(d, axis=1)[:, None]
        z = np.stack([DOM.at(*(p + n * o).T) for o in np.linspace(-w * .3, w * .3, 5)]); z = np.nanpercentile(z, 25, axis=0)
        lo = np.array([np.percentile(z[max(0, i-4):i+5], 30) for i in range(len(z))]); z = np.minimum(z, lo + .6)
        z = smooth(z[:, None], 2)[:, 0] if len(z) > 6 else z
        g0 = zed(p); z = np.maximum(z, g0 + .02)
        out.append(dict(p=np.column_stack([p, z]), w=w, kind="rail" if "railway" in t else t["highway"], ground=g0))
    return out

def with_deck(xy, B, tol=5.0):
    """Terrain height, or the bridge deck when the path runs along one."""
    z = zed(xy)
    P = np.vstack([b["p"] for b in B if b["kind"] in ("rail",) or b["kind"] in ground.WID]); from scipy.spatial import cKDTree
    d, i = cKDTree(P[:, :2]).query(xy); k = d < tol
    run = np.convolve(k.astype(float), np.ones(5), "same") >= 4
    z = np.where(k & run, np.maximum(z, P[i, 2]), z)
    return smooth(z[:, None], 3)[:, 0] if len(z) > 9 else z

def city(R, B):
    """Lines that only the city centre has."""
    area = box(-900, -1350, 1250, 1450); seen = {}
    tun = unary_union([LineString(c).buffer(4) for e, t, c in osm.lines("way") if "highway" in t and t.get("tunnel") == "yes" and t["highway"] in ground.WID and LineString(c).length > 60])
    for q in entur()["data"]["quaysByBbox"]:
        if q["name"] not in ("Bryggen", "Bradbenken", "Torget"): continue
        for c in q["estimatedCalls"]:
            s = c["serviceJourney"]
            if s["line"]["transportMode"] != "bus": continue
            pol = s["journeyPattern"].get("pointsOnLink")
            if pol: seen.setdefault((s["line"]["publicCode"], c["destinationDisplay"]["frontText"]), pol["points"])
    bus = []
    for (line, dest), pts in seen.items():
        ll = np.array(decode(pts)); xy = np.column_stack(osm.proj(ll[:, 0], ll[:, 1])); l = LineString(xy).intersection(area)
        l = l.difference(tun)
        gs = [linemerge([g])if False else g for g in getattr(l, "geoms", [l]) if g.length > 200]
        ref = Point(125, 195); gs = [g for g in gs if g.distance(ref) < 60]
        if not gs: continue
        p = smooth(resample(np.array(max(gs, key=lambda g: g.length).coords), 3), 2); z = with_deck(p, B)
        bus.append(dict(line=line, dest=dest, p=np.round(np.column_stack([p, z]), 2).tolist()))
    R["bus"] = bus; print("bus patterns", [(b["line"], b["dest"], len(b["p"]) * 3) for b in bus])
    # funicular: merge pieces, height from terrain, straight ramps through tunnels
    fs = [c for e, t, c in osm.lines("way") if t.get("railway") == "funicular"]
    fl = [LineString(c) for c in fs]; m = linemerge(unary_union(fl)); parts = list(getattr(m, "geoms", [m]))
    # endpoints of the line; two branches at the passing loop
    import networkx as nx
    G = nx.Graph(); nd = lambda p: (round(p[0], 1), round(p[1], 1))
    for l in parts: G.add_edge(nd(l.coords[0]), nd(l.coords[-1]), g=l, w=l.length) if not G.has_edge(nd(l.coords[0]), nd(l.coords[-1])) else G.add_node((nd(l.coords[0]), "b")) or (G.add_edge(nd(l.coords[0]), (nd(l.coords[0]), "b"), g=l, w=l.length), G.add_edge((nd(l.coords[0]), "b"), nd(l.coords[-1]), g=None, w=0))
    ends = sorted([n for n in G if G.degree(n) == 1], key=lambda n: n[0]); a, b = ends[0], ends[-1]
    paths = sorted(nx.all_simple_paths(G, a, b), key=len)
    F = []
    for pth in paths[:2]:
        co = []
        for u, v in zip(pth[:-1], pth[1:]):
            g = G[u][v]["g"]
            if g is None: continue
            c = np.array(g.coords); s = np.array(u if not isinstance(u[0], tuple) else u[0])
            if np.hypot(*(c[0] - s)) > np.hypot(*(c[-1] - s)): c = c[::-1]
            co += c.tolist() if not co else c[1:].tolist()
        F.append(smooth(resample(np.array(co), 4), 2))
    tz = unary_union([LineString(c).buffer(2) for e, t, c in osm.lines("way") if t.get("railway") == "funicular" and t.get("tunnel")])
    out = []
    for p in F:
        z = zed(p); k = shapely.contains_xy(tz, p[:, 0], p[:, 1]); k[:2] = False; z[:2] = 9.0, 10.2   # platform of the lower station, inside the building
        s = np.arange(len(p)); z = np.interp(s, s[~k], z[~k]); z = smooth(z[:, None], 5)[:, 0]
        out.append(np.round(np.column_stack([p, z + .15, k]), 2).tolist())
    R["funicular"] = out; print("funicular branches", len(out), [len(o) for o in out], out[0][0], out[0][-1])
    # cable car
    ST = dict(lower=(2249, -2507), upper=(3211, -2188)); py = [(2409, -2453), (2570, -2400), (3065, -2237)]; D1 = grid.load("dom1")
    top = lambda x, y, r=5: float(np.nanmax(D1.window(x-r, y-r, x+r, y+r)[0]))
    # The survey caught the two tall lattice towers well above the trees; it places and measures them better than the map does.
    A, Bb = np.array(ST["lower"], float), np.array(ST["upper"], float); u = (Bb - A) / np.hypot(*(Bb - A)); nn = np.array([-u[1], u[0]]); D1 = grid.load("dom1"); py2 = []
    for x, y in py:
        s0 = float((np.array([x, y]) - A) @ u); ss, oo = np.meshgrid(np.arange(s0 - 26, s0 + 27), np.arange(-12, 13)); q = A + ss.ravel()[:, None] * u + oo.ravel()[:, None] * nn; h = D1.at(q[:, 0], q[:, 1]) - HM.at(q[:, 0], q[:, 1]); k = int(np.nanargmax(h)); s1 = float(ss.ravel()[k]) if h[k] > 25 else s0; p = A + u * s1; g = float(HM.at(p[0], p[1])[0]); py2.append([round(float(p[0]), 1), round(float(p[1]), 1), g, g + (float(h[k]) if h[k] > 25 else 17.0)])
    R["cable"] = dict(lower=[*ST["lower"], float(HM.at(*ST["lower"])[0])], upper=[*ST["upper"], float(HM.at(*ST["upper"])[0])], pylons=py2); print("cable", R["cable"])
    # light rail
    lr = [LineString(c) for e, t, c in osm.lines("way") if t.get("railway") in ("light_rail", "tram") and t.get("tunnel") != "yes" and not t.get("service") and box(*CORE).buffer(-20).contains(LineString(c))]
    m = linemerge(unary_union(lr)); L = sorted(getattr(m, "geoms", [m]), key=lambda l: -l.length)
    R["tram"] = []
    for l in L[:6]:
        if l.length < 250: continue
        p = smooth(resample(np.array(l.coords), 4), 1); R["tram"].append(np.round(np.column_stack([p, with_deck(p, B, 3)]), 2).tolist())
    print("tram", [len(t) * 4 for t in R["tram"]], [(t[0][:2], t[-1][:2]) for t in R["tram"]])
    # Beffen across the harbour
    bf = linemerge(unary_union([LineString(c) for e, t, c in osm.lines("way") if t.get("name") == "Beffen"])); bf = max(getattr(bf, "geoms", [bf]), key=lambda g: g.length)
    R["beffen"] = np.round(resample(np.array(bf.coords), 6), 1).tolist()

def main():
    R = {}; B = bridges(); pickle.dump(B, open(WORK / "bridges.pkl", "wb")); print("bridges", len(B)); S = spans.load()
    if AREA == "bergen": city(R, B)
    else: R.update(bus=[], funicular=[], cable={}, tram=[], beffen=[], lanes={})
    decks = B + [dict(p=np.array(d["p"]), kind="trunk") for d in S]
    # general traffic: long merged road runs
    cars = []
    by = {}; BIG = ("motorway", "trunk", "primary", "secondary", "trunk_link", "tertiary")
    if AREA == "bergen": runs = [(t, h, LineString(c)) for e, t, c, h in ground.roads() if h in BIG and box(*CORE).buffer(-15).contains(LineString(c))]
    else:       # roads are cut at the edge instead, and the long bridge keeps its south end
        A = unary_union([box(*CORE).buffer(-15), box(*APPROACH).buffer(20, join_style="mitre").intersection(box(-1e5, APPROACH[1] + 5, 1e5, 1e5))]); runs = [(t, h, g) for e, t, c in osm.lines("way") for h in [t.get("highway")] if h in BIG and t.get("tunnel") != "yes" for q in [LineString(c).intersection(A)] for g in getattr(q, "geoms", [q]) if g.geom_type == "LineString" and g.length > 1]
    for t, h, g in runs: by.setdefault((h in ("motorway", "trunk", "trunk_link"), t.get("oneway") == "yes"), []).append(g)
    for (fast, one), ls in by.items():
        m = linemerge(ls)
        for l in getattr(m, "geoms", [m]):
            if l.length < 160: continue
            p = smooth(resample(np.array(l.coords), 5), 1); z = with_deck(p, decks)
            cars.append(dict(fast=fast, one=one, p=np.round(np.column_stack([p, z]), 2).tolist()))
    R["roads"] = cars; print("road runs", len(cars), round(sum(len(c["p"]) for c in cars) * 5 / 1000, 1), "km")
    # walkers: pedestrian streets and paved footways near the harbour and Torgallmenningen
    solid = np.load(WORK / "solid1.npy"); W = []
    for e, t, c in osm.lines("way"):
        h = t.get("highway")
        if h not in (("footway", "pedestrian", "living_street", "steps") if AREA == "bergen" else ("footway", "cycleway", "pedestrian", "living_street")) or ground.is_lowered(t) or t.get("bridge") == "yes": continue
        g = LineString(c)
        if AREA != "bergen":
            if g.length < 18 or not box(*CORE).buffer(-5).contains(g): continue
        elif g.length < 18 or Point(170, 60).distance(g) > 560 and not box(1130, -230, 1260, -30).intersects(g): continue
        p = resample(c, 3); r = (CORE[3] - p[:, 1]).astype(int); q = (p[:, 0] - CORE[0]).astype(int)
        if solid[r, q].mean() > .15: continue
        W.append(np.round(np.column_stack([p, zed(p)]), 2).tolist())
    R["walk"] = W; print("walk paths", len(W), round(sum(len(w) for w in W) * 3 / 1000, 1), "km")
    lamps = [(p[0], p[1]) for e, t, p in osm.nodes("node") if t.get("highway") == "street_lamp" and box(*CORE).contains(Point(p))]
    R["lamps"] = np.round(np.column_stack([lamps, zed(np.array(lamps))]), 2).tolist() if lamps else []
    if AREA != "bergen": json.dump(R, open(WORK / "routes.json", "w")); return
    stops = [(p[0], p[1], t.get("name", "")) for e, t, p in osm.nodes("node") if t.get("highway") == "bus_stop" and box(-300, -300, 500, 700).contains(Point(p))]
    R["stops"] = [[round(x, 1), round(y, 1), round(float(H1.at(x, y)[0]), 2), n] for x, y, n in stops]
    json.dump(R, open(WORK / "routes.json", "w"))
if __name__ == "__main__": main()
