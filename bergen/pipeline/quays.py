"""Quays and jetties of Flatøy. Run it with AREA=flatoy; `trace` as an argument reads the map again, without it the saved outlines are used.
OpenStreetMap has one quay for the whole island, so the outlines are traced from the grey quay areas on Kartverket's topographic map (WMS, CC BY 4.0) at 4 px/m, which puts them
within about half a metre. Writes quays.json (outlines, kinds) and puts them among the piers of data/flatoy/scene.json. past.py takes from here what stood in the earlier years.
Two are named: `ferry`, the ferry quay in Nordra Krossnesvika on the west side, and `boats`, the boat quay at the end of Flatøyvegen on the east side.
Heights: 0.5 m for the narrow floating jetties, else the ground beside the quay, kept between 1.2 and 2 m."""
import json, sys, urllib.parse, urllib.request
import cv2, numpy as np, shapely
from concurrent.futures import ThreadPoolExecutor
from common import *
FILE = HERE / "quays.json"; BOX = (-3300, 14900, -1700, 16900); PX, STEP = 4, 400; NAMED = dict(ferry=(-2662, 15648), boats=(-1832, 15710), old=(-1829, 15673), works=(-2850, 15829), leftover=(-2774, 15767))

def trace():
    x0, y0, x1, y1 = BOX; im = np.zeros(((y1 - y0) * PX, (x1 - x0) * PX, 3), "u1")
    def get(t):
        x, y = t; q = dict(service="WMS", version="1.3.0", request="GetMap", layers="topo", styles="", crs="EPSG:25832", bbox=f"{x + ORIGIN[0]},{y + ORIGIN[1]},{x + STEP + ORIGIN[0]},{y + STEP + ORIGIN[1]}", width=STEP * PX, height=STEP * PX, format="image/png")
        return t, cv2.imdecode(np.frombuffer(urllib.request.urlopen("https://wms.geonorge.no/skwms1/wms.topo?" + urllib.parse.urlencode(q), timeout=60).read(), "u1"), 1)
    with ThreadPoolExecutor(4) as e:
        for (x, y), a in e.map(get, [(x, y) for x in range(x0, x1, STEP) for y in range(y0, y1, STEP)]): im[(y1 - y - STEP) * PX:(y1 - y) * PX, (x - x0) * PX:(x - x0 + STEP) * PX] = a
    g = (np.abs(im.astype(int) - 128).max(2) <= 4).astype("u1"); g = cv2.morphologyEx(cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((5, 5), "u1")), cv2.MORPH_OPEN, np.ones((3, 3), "u1")); out = []
    for c in cv2.findContours(g, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]:
        if cv2.contourArea(c) < 8 * PX * PX: continue
        r = [[round(float(x0 + (u + .5) / PX), 2), round(float(y1 - (v + .5) / PX), 2)] for u, v in cv2.approxPolyDP(c, 1.6, True)[:, 0]]; out.append(dict(r=r, floating=bool(min(cv2.minAreaRect(c)[1]) < 3.2 * PX and cv2.contourArea(c) > 20 * PX * PX)))
    for k, p in NAMED.items(): min(out, key=lambda q: shapely.Polygon(q["r"]).distance(shapely.Point(p)))["name"] = k
    FILE.write_text(json.dumps(sorted(out, key=lambda q: q["r"][0]), separators=(",", ":"), ensure_ascii=False))

def load(height, land):
    """The quays as the page's piers; `height(x, y)` and `land(x, y)` read today's ground."""
    out = []
    for q in json.loads(FILE.read_text()):
        g = shapely.make_valid(shapely.Polygon(q["r"])); x0, y0, x1, y1 = g.bounds; u, v = (a.ravel() for a in np.meshgrid(np.arange(x0 - 4, x1 + 4), np.arange(y0 - 4, y1 + 4))); ok = shapely.contains_xy(g.buffer(4), u, v) & land(u, v)
        z = .5 if q["floating"] else float(np.clip(np.median(height(u[ok], v[ok])), 1.2, 2)) if ok.any() else 1.4
        out.append(dict(z=round(z, 2), r=q["r"], h=[], **({} if q["floating"] else {"c": 1}), **({"name": q["name"]} if "name" in q else {})))
    return out

if __name__ == "__main__":
    if "trace" in sys.argv: trace()
    from trim import join, unpack
    H, HM = unpack(OUT / "height.bin.gz"); N = 3200; LAND = np.unpackbits(H["land"]).reshape(N, N) > 0; Z = np.cumsum(join(H["core"], "<i2").reshape(1600, 1600), 1, dtype="i2") / 50.; at = lambda a, s: lambda x, y: a[((CORE[3] - y) / s).astype(int).clip(0, a.shape[0] - 1), ((x - CORE[0]) / s).astype(int).clip(0, a.shape[1] - 1)]
    S = json.loads((OUT / "scene.json").read_text()); Q = load(at(Z, 2), at(LAND, 1)); have = shapely.union_all([shapely.Polygon(p["r"]) for p in S["piers"] if not p.get("traced")] or [shapely.Point(0, 0)]); new = [dict(q, traced=1) for q in Q if shapely.Polygon(q["r"]).buffer(0).intersection(have).area < 2 and q["r"][0][0] > CORE[0]]
    S["piers"] = [p for p in S["piers"] if not p.get("traced")] + new; (OUT / "scene.json").write_text(json.dumps(S, separators=(",", ":"), ensure_ascii=False)); print(len(Q), "quays traced,", len(new), "added, piers now", len(S["piers"])); print({q["name"]: q["z"] for q in Q if "name" in q}, sorted(q["z"] for q in new))
