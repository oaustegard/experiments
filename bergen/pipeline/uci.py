"""The courses of the road cycling World Championships of 2017 in Bergen: one lap of the road race and the men's time trial. Needs the finished data of the centre and the region.

Which streets the riders took comes from the traces at cyclingstage.com; the lines themselves are the streets of OpenStreetMap that lie under those traces.
Each line is then moved to the middle of the road that the page draws, and gets its width from the same picture of the ground (signed distance to the kerb).
Heights are Kartverket's terrain model, the page's own bridge decks, and straight lines through the tunnels. Writes data/uci.json and results/uci.json."""
import gzip, heapq, json, re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
from pyproj import Transformer
from scipy import ndimage as ni
from scipy.spatial import cKDTree
import fetch
from common import *

T = Transformer.from_crs(4326, 25832, always_xy=True); DS = 2
COURSES = {"uci-road": "route", "uci-tt": "route-itt"}
SKIP = {"steps", "construction", "proposed", "corridor", "elevator", "platform", "raceway", "via_ferrata"}; SOFT = dict(footway=3, path=3, cycleway=2.5, pedestrian=1.3, track=1.3, service=1.5)
gauss = lambda a, m: ni.gaussian_filter1d(a, m / DS, axis=0, mode="nearest")

def streets():
    q = "[out:json][timeout:60];way[highway](60.325,5.285,60.415,5.405);out tags geom;"; E = json.loads(fetch.get("https://maps.mail.ru/osm/tools/overpass/api/interpreter", RAW / "uci_ways.json", ("data=" + q).encode()).read_text())["elements"]
    N, xy, adj, W = {}, [], defaultdict(list), {}
    def node(p):
        k = round(p["lon"], 7), round(p["lat"], 7)
        if k not in N: N[k] = len(xy); xy.append(np.array(T.transform(*k)) - ORIGIN)
        return N[k]
    for e in E:
        t = e["tags"]; h = t["highway"]
        if h in SKIP or t.get("area") == "yes" or t.get("tunnel") and h in ("cycleway", "footway", "path"): continue
        W[e["id"]] = t; g = [node(p) for p in e["geometry"]]; f = SOFT.get(h, 1)
        for a, b in zip(g, g[1:]):
            if a == b: continue
            d = np.hypot(*(xy[b] - xy[a])); n = max(1, int(np.ceil(d / 6))); c = [a]
            for i in range(1, n): xy.append(xy[a] + (xy[b] - xy[a]) * i / n); c.append(len(xy) - 1)
            for u, v in zip(c, c[1:] + [b]): adj[u].append((v, d / n, f, e["id"])); adj[v].append((u, d / n, f, e["id"]))
    return np.array(xy), adj, W
def trace(name):
    s = fetch.get(f"https://cdn.cyclingstage.com/images/world-championships/2017/{name}.kml", RAW / f"uci_{name}.kml").read_text(); K = np.vstack([[[float(v) for v in t.split(",")[:2]] for t in b.split() if "," in t] for b in re.findall(r"<coordinates>(.*?)</coordinates>", s, re.S)])
    K = np.column_stack(T.transform(*K.T)) - ORIGIN; d = np.r_[0, np.cumsum(np.hypot(*np.diff(K, axis=0).T))]; k = np.r_[True, np.diff(d) > 0]; t = np.arange(0, d[-1], 6); return np.column_stack([np.interp(t, d[k], K[k, i]) for i in (0, 1)])
def match(K, XY, adj, tree):
    """The cheapest walk through the streets that keeps up with the trace: a search over pairs of (street node, place on the trace)."""
    near = [{j: float(np.hypot(*(XY[j] - p))) for j in tree.query_ball_point(p, 28)} for p in K]; best = {(j, 0): d for j, d in near[0].items()}; prev = {}; Q = [(d, j, 0) for j, d in near[0].items()]; heapq.heapify(Q)
    def go(v, m, cost, frm):
        if v in near[m] and cost < best.get((v, m), 1e18): best[v, m] = cost; prev[v, m] = frm; heapq.heappush(Q, (cost, v, m))
    while Q:
        c, u, i = heapq.heappop(Q)
        if c > best[u, i]: continue
        if i == len(K) - 1: break
        go(u, i + 1, c + 6 * (.4 + near[i + 1].get(u, 99) ** 2 / 60), (u, i, None))
        for v, l, f, w in adj[u]:
            for m in (i, i + 1): go(v, m, c + l * (.5 * f + near[m].get(v, 99) ** 2 / 60), (u, i, w))
    P, s = [], (u, i)
    while s in prev: a, b, w = prev[s]; P.append((s[0], w)); s = (a, b)
    P = [(s[0], None)] + P[::-1]; out = [P[0]]
    for n, w in P[1:]:
        if n != out[-1][0]: out.append((n, w))
    i = 1
    while i < len(out) - 1:         # there and back again on the same nodes is a slip of the trace
        if out[i - 1][0] == out[i + 1][0]: del out[i:i + 2]; i = max(1, i - 1)
        else: i += 1
    return XY[[n for n, _ in out]], [w for _, w in out][1:]

class Page:
    """What the page draws: metres inside the kerb, and bridge decks."""
    def __init__(P): P.cell = {}; P.core = cv2.imread(str(OUT / "groundA.webp"))[..., 2].astype("f4"); P.decks = [np.array(g["p"]) for g in json.loads((OUT / "scene.json").read_text())["bridges"]]; P.dw = [g["w"] for g in json.loads((OUT / "scene.json").read_text())["bridges"]]
    def tile(P, i, j):
        if (i, j) not in P.cell:
            f = OUT / "region" / f"{i}_{j}.bin.gz"; pic = None
            if f.exists():
                raw = gzip.decompress(f.read_bytes()); n = int.from_bytes(raw[:4], "little"); h = json.loads(raw[4:4 + n]); t, s, o = h["arrays"]["g"]; pic = cv2.imdecode(np.frombuffer(raw, "u1", s[0], 4 + n + o), cv2.IMREAD_COLOR)[..., 2].astype("f4")
                for g in h["meta"]["bridges"]: P.decks.append(np.array(g["p"])); P.dw.append(g["w"])
            P.cell[i, j] = pic
        return P.cell[i, j]
    def kerb(P, q):
        o = np.full(len(q), np.nan); x, y = q.T; k = (x > CORE[0]) & (x < CORE[2]) & (y > CORE[1]) & (y < CORE[3]); r = (CORE[2] - CORE[0]) / P.core.shape[1]; o[k] = ni.map_coordinates(P.core, [(CORE[3] - y[k]) / r - .5, (x[k] - CORE[0]) / r - .5], order=1, mode="nearest")
        for c in {(int(a // 2000), int(b // 2000)) for a, b in q[~k]}:
            m = ~k & (x // 2000 == c[0]) & (y // 2000 == c[1]); a = P.tile(*c)
            if a is not None: r = 2000 / a.shape[0]; o[m] = ni.map_coordinates(a, [((c[1] + 1) * 2000 - y[m]) / r - .5, (x[m] - c[0] * 2000) / r - .5], order=1, mode="nearest")
        return (o - 128) / 24
    def deck(P, q, z):
        """Height of the deck under each point: the one nearest to z where two cross."""
        o = np.full(len(q), np.nan)
        for d, w in zip(P.decks, P.dw):
            if not ((q >= d[:, :2].min(0) - w) & (q <= d[:, :2].max(0) + w)).all(1).any(): continue
            for a, b in zip(d, d[1:]):
                v = b[:2] - a[:2]; L = np.hypot(*v) or 1; t = (q - a[:2]) @ v / L; e = np.abs((q - a[:2]) @ np.array([-v[1], v[0]]) / L); h = a[2] + (b[2] - a[2]) * t / L; k = (t > -.6) & (t < L + .6) & (e < w / 2 + .5) & (np.isnan(o) | (np.abs(h - z) < np.abs(o - z))); o[k] = h[k]
        return o

def build(name, K, net, page, dtm):
    q, ways = match(K, net[0], net[1], cKDTree(net[0])); W = net[2]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; t = np.arange(0, s[-1], DS); at = np.clip(np.searchsorted(s, t, "right") - 1, 0, len(ways) - 1); tag = [W[ways[i]] for i in at]
    p = gauss(np.column_stack([np.interp(t, s, q[:, i]) for i in (0, 1)]), 3); tun = np.array(["tunnel" in g for g in tag]); bri = np.array(["bridge" in g for g in tag])
    # to the middle of the drawn road, by at most 4 m, and slowly. Where a side street or a square opens, the kerb is missing on that side and the line keeps the shift it had
    def sides(p):
        d = np.gradient(p, axis=0); d /= np.hypot(*d.T)[:, None]; n = np.column_stack([-d[:, 1], d[:, 0]]); O = np.arange(0, 7.1, .25); out = []
        for q in (1, -1): k = np.stack([page.kerb(p + q * o * n) for o in O], 1); k = np.where(np.isnan(k), -1, k); out.append(np.where((k < 0).any(1), O[np.argmax(k < 0, 1)], 7.))
        return *out, n
    def fill(v, ok): i = np.arange(len(v)); return np.interp(i, i[ok], v[ok])
    for _ in range(3): l, r, n = sides(p); off = (l - r) / 2; ok = (l < 6.5) & (r < 6.5) & (l + r > 2.4) & ~tun & ~bri; off = np.clip(gauss(ni.median_filter(fill(off, ok), 9, mode="nearest"), 10), -4, 4); off[tun | bri] = 0; off = gauss(off, 6); p = gauss(p + off[:, None] * n, 2.5)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; u = np.arange(0, s[-1], DS); p = np.column_stack([np.interp(u, s, p[:, i]) for i in (0, 1)]); j = np.clip(np.round(np.interp(u, s, np.arange(len(s)))).astype(int), 0, len(tag) - 1); tun, bri, tag = tun[j], bri[j], [tag[i] for i in j]
    a, (x0, y0), r_ = dtm; z = ni.map_coordinates(a, [(y0 - p[:, 1]) / r_ - .5, (p[:, 0] - x0) / r_ - .5], order=1)
    # a tunnel begins where the ground rises above the road
    for q in np.flatnonzero(np.diff(np.r_[0, tun, 0])).reshape(-1, 2).tolist():
        i, k = q; tun[i:k] = False; zi, zk = np.median(z[i - 12:i - 5]), np.median(z[k + 5:k + 12]); i = next(m for m in range(i - 6, i + 12) if z[m] > zi + 1.2) - 1; k = next(m for m in range(k + 6, k - 12, -1) if z[m] > zk + 1.2) + 1; tun[i:k + 1] = True
    l, r, n = sides(p); w = np.minimum((l + r) / 2, np.minimum(l, r) + .6); w[tun | bri] = 3.2; w = np.clip(gauss(ni.minimum_filter1d(ni.median_filter(w, 9), 5), 6), 1.9, 5.2)
    g = page.deck(p, gauss(np.where(bri, np.nan_to_num(z), z), 20)); on = bri & ~np.isnan(g); z[on] = g[on]; hide = tun | bri & ~on; z[hide] = np.interp(u[hide], u[~hide], z[~hide]); z = gauss(z, 5)
    names = []
    for i, g in enumerate(tag):
        v = (g.get("name") or g.get("tunnel:name") or g.get("bridge:name") or "").replace("Puddefjord bru", "Puddefjordsbroen")
        if v and (not names or names[-1][1] != v): names.append([int(u[i]), v])
    names = [a for a, b in zip(names, names[1:] + [[1e9]]) if b[0] - a[0] > 45]; names = [a for i, a in enumerate(names) if not i or names[i - 1][1] != a[1]]
    lim = np.flatnonzero(np.diff(np.r_[0, tun, 0])).reshape(-1, 2); zs = gauss(z, 25); up = float(np.maximum(0, np.diff(zs)).sum())
    print(name, f"{u[-1] / 1000:.2f} km, climbs {up:.0f} m, top {z.max():.0f} m, width {np.percentile(w, [5, 50, 95]).round(1)}, off the road {np.mean(page.kerb(p)[~(tun | bri)] < 0) * 100:.1f}%, moved by {np.percentile(np.abs(off), 95):.1f} m at most in 95%, steepest {np.max(np.abs(np.gradient(zs) / DS)) * 100:.0f}%, tunnels {(lim * DS).tolist()}")
    keep = np.unique(np.r_[0, np.flatnonzero(np.arange(len(u)) % 4 == 0), lim.ravel().clip(0, len(u) - 1), len(u) - 1])
    for _ in range(3): keep = np.union1d(keep, np.flatnonzero(np.hypot(*[np.interp(np.arange(len(u)), keep, p[keep, m]) - p[:, m] for m in (0, 1)]) > .08))     # more points where the road bends
    c = np.round(np.column_stack([p * 10, z * 20, w * 10])[keep]).astype(int)
    return dict(ds=DS, i=np.diff(keep, prepend=0).tolist(), **{k: np.diff(c[:, m], prepend=0).tolist() for m, k in enumerate("xyzw")}, tunnels=(lim * DS).tolist(), names=names), dict(km=round(u[-1] / 1000, 2), climb_m=round(up), top_m=round(float(z.max())), trace_off_median_m=round(float(np.median(cKDTree(K).query(p)[0])), 1), off_the_drawn_road_percent=round(float(np.mean(page.kerb(p)[~(tun | bri)] < 0) * 100), 1), tunnels_m=[int((b - a) * DS) for a, b in lim])

def main():
    net = streets(); Ks = {k: trace(f) for k, f in COURSES.items()}; allk = np.vstack(list(Ks.values())); lo, hi = np.floor(allk.min(0) / 100) * 100 - 100, np.ceil(allk.max(0) / 100) * 100 + 100; f = RAW / "uci_dtm.npy"; S = 1000
    if not f.exists():
        X, Y = np.arange(lo[0], hi[0], S), np.arange(lo[1], hi[1], S)[::-1]
        with ThreadPoolExecutor(6) as ex: J = [[ex.submit(fetch.tile, "Prosjekt_DTM", x, y, S, S, 2) for x in X] for y in Y]; np.save(f, np.block([[j.result() for j in r] for r in J]))
    a = np.load(f); a = np.where(np.isfinite(a), a, 0); dtm = a, (lo[0], np.arange(lo[1], hi[1], S)[-1] + S), 2; page = Page(); out, res = {}, {}
    for k, K in Ks.items(): out[k], res[k] = build(k, K, net, page, dtm)
    (OUT / "uci.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False)); (ROOT / "results" / "uci.json").write_text(json.dumps(res, indent=1, ensure_ascii=False) + "\n"); print("uci.json", (OUT / "uci.json").stat().st_size, {k: v["names"] for k, v in out.items()})
if __name__ == "__main__": main()
