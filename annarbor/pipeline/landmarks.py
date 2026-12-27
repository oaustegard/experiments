"""Measurements for the landmarks that the page draws from models of its own (deepzoom/ann-arbor-3d/landmarks.js), taken from the laser survey.

  python3 landmarks.py      data/landmarks.json on the page, and work/bowl.pkl: the rim of Michigan Stadium, inside which area.ground lays the ground just under the stands

Run after levels.py cut and before cells.py build. All in metres: x east and y north of the map's corner, z above the sea."""
import json, pickle, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
import numpy as np, shapely
from scipy import ndimage as ni
from shapely.geometry import Polygon
from common import *
import cells, grid
def r1(a, k=1): return np.round(np.asarray(a, float), k).tolist()
def ring(hx, hy, R):
    """Points round a rectangle with rounded corners, from the middle of the east side against the clock, each with the way out."""
    P = []
    for (a, b), t in (((1, 1), 0), ((-1, 1), 90), ((-1, -1), 180), ((1, -1), 270)):
        s = (hy if t % 180 == 0 else hx) - R; n = max(2, round(2 * s / 5)); d = np.radians(t); o = np.array([np.cos(d), np.sin(d)]); u = np.array([-o[1], o[0]]); far = hx if t % 180 == 0 else hy
        P += [(*(o * far + u * v), *o) for v in np.linspace(-s, s, n)]; c = np.array([a * (hx - R), b * (hy - R)]); P += [(*(c + R * np.array([np.cos(v), np.sin(v)])), np.cos(v), np.sin(v)) for v in d + np.radians(np.linspace(0, 90, 13)[1:-1])]
    return np.array(P)
def stadium():
    """Michigan Stadium: the wall round the field, lines up the stands from there to the rim with their heights, and the two buildings beside the stands with the blocks on their roofs."""
    w = (140, -1230, 460, -860); Z = ni.median_filter(cells.surface(w), 3); g = grid.Grid(Z, w, .5); c, h, R = np.array([299.1, -1045.]), (34.4, 60.4), 12.; P = ring(*h, R); S = np.arange(0, 80, .5); F = float(np.median(Z[int((w[3] - c[1]) * 2) - 60:int((w[3] - c[1]) * 2) + 60, int((c[0] - w[0]) * 2) - 40:int((c[0] - w[0]) * 2) + 40])); rays = []
    for x, y, a, b in P:
        z = g.at(c[0] + x + a * S, c[1] + y + b * S, 1); d = np.diff(ni.median_filter(z, 3)); i = next((i for i in range(80, len(d)) if d[i] < -.8 or d[i] > 1.6), len(d)); rays.append((S[i], ni.uniform_filter1d(np.interp(np.linspace(0, S[i] - .5, 13), S, z), 3)))
    rim = ni.median_filter(np.array([r[0] for r in rays]), 5, mode="wrap"); H = np.array([r[1] for r in rays]); H = ni.uniform_filter1d(ni.median_filter(H, (5, 1), mode="wrap"), 5, axis=0, mode="wrap"); H[:, 0] = F + 1.25
    pickle.dump(Polygon(c + P[:, :2] + P[:, 2:] * rim[:, None]).buffer(0), open(WORK / "bowl.pkl", "wb"))
    L = [q for p in (WORK / "levels").glob("*.pkl") for v in pickle.load(open(p, "rb")).values() for q in v if q.within(shapely.box(*w))]; top = lambda q: (lambda m: float(np.median(g.at(X[m], Y[m], 1))) if m.any() else 0)(shapely.contains_xy(q.buffer(-1), X, Y)); X, Y = np.meshgrid(np.arange(w[0], w[2], .5), np.arange(w[1], w[3], .5)); T = [(q, top(q)) for q in L]; sides = {}
    for name, x in (("west", (150, 222)), ("east", (375, 430))):
        V = [(q, z) for q, z in T if x[0] < q.centroid.x < x[1] and -1145 < q.centroid.y < -940 and z > 288]; u = shapely.union_all([q.buffer(1.2, join_style="mitre") for q, _ in V]).buffer(-1.2, join_style="mitre"); u = max(getattr(u, "geoms", [u]), key=lambda q: q.area)
        sides[name] = dict(outline=r1(shapely.geometry.polygon.orient(Polygon(u.exterior).simplify(1.)).exterior.coords[:-1]), blocks=[dict(z=round(z, 1), at=r1(shapely.geometry.polygon.orient(q.simplify(.8)).exterior.coords[:-1])) for q, z in V if q.area > 40])
    return dict(centre=r1(c), half=h, corner=R, field=round(F, 2), rays=[[*r1(p, 2), round(float(s), 1), *r1(z, 2)] for p, s, z in zip(P, rim, H)], **sides)
def village():
    """Wolverine Village: every wall that stands free, with the height it starts from (the ground or a lower roof in front of it), its eave and its kind: 0 a wing, 1 the end of a gabled house, 2 a tower, 3 a low hall, 4 the long side of a gabled house."""
    B = [b for p in (WORK / "cells").glob("0_-[12].pkl") for b in pickle.load(open(p, "rb"))["bld"] if b["tags"].get("name", "").startswith("Wolverine Village")]; out = []; G = [b["poly"].simplify(.5) for b in B]
    for b, g in zip(B, G):
        h = b["eave"] - b["zb"]; P = np.array(shapely.geometry.polygon.orient(Polygon(g.exterior)).exterior.coords); steep = b["slope"] > .12; long_ = max(np.hypot(*(P[1:] - P[:-1]).T))
        for p, q in zip(P[:-1], P[1:]):
            L = float(np.hypot(*(q - p)))
            if L < 4.4: continue
            u = (q - p) / L; n = np.array([u[1], -u[0]]); T = [shapely.Point(p + u * L * t + n * .9) for t in (.2, .5, .8)]; low = max([c["eave"] if k.contains(t) else b["zb"] for t in T for c, k in zip(B, G) if c is not b] + [b["zb"]])
            if b["eave"] - low < 3.5: continue
            end = steep and L < .95 * long_ and L < 17 and h > 12; W = b["walls"]; m = [k for k in W if shapely.LineString([p, q]).distance(shapely.Point((k[0] + k[2]) / 2, (k[1] + k[3]) / 2)) < .7]; top = min([min(k[4], k[5]) for k in m] or [b["eave"]]) if steep else b["eave"]
            out.append([*r1(p, 2), *r1(q, 2), round(float(low), 2), round(float(top), 2), round(float(b["zb"]), 2), (1 if end else 4) if steep else 3 if h < 14 else 2 if h > 24.5 else 0])
    return out
if __name__ == "__main__":
    D = dict(stadium=stadium(), village=village()); OUT.mkdir(parents=True, exist_ok=True); (OUT / "landmarks.json").write_text(json.dumps(D, separators=(",", ":"))); s = D["stadium"]; print(len(s["rays"]), "lines up the stands, rim", min(r[-1] for r in s["rays"]), max(r[-1] for r in s["rays"]), "field", s["field"], {k: (len(s[k]["outline"]), [b["z"] for b in s[k]["blocks"]]) for k in ("west", "east")}, (OUT / "landmarks.json").stat().st_size, "bytes")
