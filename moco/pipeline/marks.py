"""Paint on the roads, and the middle lines of all that can be cycled on: the lines each block needs for its yellow middle lines, white lane lines, edge lines and crosswalks. The page draws the stripes; this says where they run.

  python3 marks.py I,J      prints what it finds in one block"""
import pickle, sys
import numpy as np, shapely
from shapely.geometry import LineString, box
from common import *
from mapdata import WID, width

ONE, BRIDGE, MIDDLE, EDGE, CROSS, WAY = 1, 2, 4, 8, 16, 32
PAINTED = ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link")
def lanes(t):
    try: n = int(float(str(t.get("lanes", 0)).split(";")[0]))
    except ValueError: n = 0
    one = t.get("oneway") in ("yes", "1", "-1") or t["highway"] == "motorway"; return max(1, min(n or max(1 if one else 2, round((width(t) - .4) / 3.5)), 9)), one
def ends(c): a, b, d, e = c[0], c[min(1, len(c) - 1)], c[-2], c[-1]; return (a, (b - a) / max(np.hypot(*(b - a)), 1e-6)), (e, (d - e) / max(np.hypot(*(d - e)), 1e-6))
def lines(i, j):
    """(kind, lanes, width, points) for every painted line in a block."""
    w = box(i * C, j * C, i * C + C, j * C + C); F = pickle.load(open(WORK / "feat" / f"{i}_{j}.pkl", "rb"))["road"]; R = [(t, np.asarray(c)[:, :2]) for t, c in F if t["highway"] in WID and t["highway"] != "service" and len(c) > 1]; out = []
    for t, c in F:      # what a rider can follow: the page reads the width of the road from it, to keep to the right
        h = t["highway"]; g = LineString(np.asarray(c)[:, :2]) if len(c) > 1 else None
        if g is None or not (h in WID and h != "motorway" and t.get("service") not in ("driveway", "parking_aisle") or h in ("cycleway", "track", "path", "pedestrian")) or not g.intersects(w): continue
        for q in shapely.get_parts(g.intersection(w)):
            if q.geom_type == "LineString" and q.length > 4: q = np.asarray(q.simplify(.4).coords); q = q[::-1] if t.get("oneway") == "-1" else q; out.append((WAY | ONE * (t.get("oneway") in ("yes", "1", "-1")), 1, width(t), q))
    if not R: return out
    L = [LineString(c) for _, c in R]; W = [width(t) for t, _ in R]; T = shapely.STRtree(L)
    for k, (t, c) in enumerate(R):
        h = t["highway"]; g = L[k]
        if h not in PAINTED or not g.intersects(w): continue
        # the paint stops short of every road that meets this one at an angle; a piece that carries it on does not count
        cut = []
        for m in T.query(g, predicate="intersects"):
            if m == k or t.get("layer") != R[m][0].get("layer"): continue
            on = any(np.hypot(*(p - q)) < .5 and u @ v < -.85 for p, u in ends(c) for q, v in ends(R[m][1]))
            if not on: x = g.intersection(L[m]); cut.append(x.buffer(W[m] / 2 + 2.2))
        n, one = lanes(t); f = ONE * one | BRIDGE * bool(t.get("bridge")) | MIDDLE * (not one) | EDGE * (h in ("motorway", "trunk", "unclassified", "motorway_link", "trunk_link") or n > 2 or t.get("sidewalk") in ("no", "none")); d = shapely.difference(g, shapely.union_all(cut)) if cut else g; d = d.intersection(w)
        for q in shapely.get_parts(d):
            if q.geom_type == "LineString" and q.length > 5: q = np.asarray(q.simplify(.06).coords); q = q[::-1] if t.get("oneway") == "-1" else q; out.append((f, n, W[k], q))
    road = shapely.union_all([l.buffer(v / 2 - .3, cap_style="flat") for (t, _), l, v in zip(R, L, W) if not t.get("bridge")])
    for t, c in F:
        if t.get("footway") != "crosswalk" or t.get("bridge") or len(c) < 2: continue
        for q in shapely.get_parts(LineString(np.asarray(c)[:, :2]).intersection(road).intersection(w)):
            if q.geom_type == "LineString" and 3 < q.length < 45: q = np.asarray(q.coords); out.append((CROSS, 1, 2.6, np.array([q[0], q[-1]])))
    return out
if __name__ == "__main__":
    for a in sys.argv[1:]:
        i, j = map(int, a.split(",")); L = lines(i, j); print(a, len(L), "lines,", sum(q[0] == CROSS for q in L), "crosswalks,", sum(q[0] & WAY > 0 for q in L), "ways,", round(sum(np.hypot(*np.diff(q[3], axis=0).T).sum() for q in L) / 1e3, 1), "km,", sum(len(q[3]) for q in L), "points"); print(*[(q[0], q[1], round(q[2], 1), len(q[3])) for q in L[:6]], sep="\n")
