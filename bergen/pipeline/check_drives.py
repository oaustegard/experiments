"""How far each home on Flatøy is from road surface that joins up with the rest, in every year. Run it with AREA=flatoy after past.py: python3 check_drives.py NAME=DATA ...
Reads the ground pictures and buildings that the page downloads, from each folder DATA (data/flatoy of a copy of the page), and writes the numbers to results/drives.json under NAME.
Homes are the buildings that drives.py lists, and the added houses of earlier years that past.json lists as house, farmhouse, school or small."""
import json, sys
from pathlib import Path
import cv2, numpy as np, shapely
import drives, past
from common import *
T = past.T; ISLE = drives.island(past.LAND); NEAR = cv2.dilate(ISLE.astype("u1"), drives.disk(6)) > 0; OWN = json.loads(drives.FILE.read_text())["homes"]; FEET = past.footprints(set(OWN)); HOME = ("house", "farmhouse", "school", "small")
def added(D, y):
    """The houses that the page adds in that year, on the island. The kind of each building is that of the entry in past.json that is near and closest in size."""
    P, m = past.unpack(D / "past" / f"{y}.bin.gz"); stand = np.unpackbits(P["stand"]) > 0; L = T["lost"].get(str(y), []) + (T["station"] + (T["station1947"] if y == 1947 else []) if y < 1950 else []); gs = []
    if "x_zb" not in P: return stand, gs
    at = np.array([q[1:3] for q in L], float); size = np.array([(q[3] or past.KIND[q[0]][0]) * (q[4] or past.KIND[q[0]][1]) for q in L]); p = past.join(P["x_p"], "<i2").reshape(3, -1); b = np.cumsum(past.join(P["x_b"], "<i4"))
    for ox, oy, _, v0, vc, *_ in m["extra"]:
        xy = np.column_stack([ox + p[0, v0:v0 + vc] / 80, oy + p[1, v0:v0 + vc] / 80]); k = b[v0:v0 + vc]
        for u in np.unique(k):
            g = shapely.MultiPoint(xy[k == u]).convex_hull; c = np.array(g.centroid.coords[0]); d = np.hypot(*(at - c).T)
            if NEAR[drives.at([c])][0] and L[int(np.where(d < d.min() + 20, abs(size - g.area), 1e9).argmin())][0] in HOME: gs.append(g)
    return stand, gs
F = HERE.parent / "results" / "drives.json"; R = json.loads(F.read_text()) if F.exists() else {}
for name, D in (a.split("=", 1) for a in sys.argv[1:]):
    D = Path(D); R[name] = {}
    for y in (1931, 1947, 1984, 1996, 0):
        stand, new = added(D, y) if y else (None, []); H = [FEET[i] for i in OWN if not y or stand[i]] + new; ga = cv2.imread(str(D / (f"past/{y}a.webp" if y else "groundA.webp"))); d = drives.gaps(H, drives.joined(ga[..., 2] > 112, ISLE))
        R[name][str(y or "today")] = q = dict(homes=len(H), over_8_m=int((d > 8).sum()), farthest_m=round(float(d.max()), 1), where=[[round(v) for v in H[i].centroid.coords[0]] for i in np.argsort(-d)[:3] if d[i] > 8]); print(name, y or "today", q, flush=True)
F.write_text(json.dumps(R, indent=1) + "\n")
