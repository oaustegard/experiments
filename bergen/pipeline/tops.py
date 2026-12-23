"""Mountain tops the page can fly you to for a free run. Needs AREA=region and the cells already packed.

  python3 tops.py          data/region/tops.json

A top is a named peak on the map that stands inside the detailed land, is the highest named one within 1.3 km, and has at least 90 m of fall below it within 1.2 km.
The seven mountains of Bergen, as the city lists them, are always among them.
The page sets you down facing the way that falls most without a cliff in it, and with no house in the first 80 m."""
import json, pickle
import numpy as np, shapely
import cells, osm
from cells import C, raw
from common import *

LOW, APART, DROP = 100, 1300, 90
SEVEN = ("Lyderhorn", "Damsgårdsfjellet", "Løvstakken", "Ulriken", "Fløyfjellet", "Rundemanen", "Sandviksfjellet")
AREAS = (("Around Bergen", lambda x, y: y < 5200), ("Åsane and Osterøy", lambda x, y: x > -3000 and y < 13700), ("Holsnøy", lambda x, y: x < -3300 and y < 33000), ("The rest of Alver", lambda x, y: True))

class Ground:       # the survey, one square at a time
    def __init__(self, have): self.have, self.a = have, {}
    def at(self, x, y):
        k = int(x // C), int(y // C)
        if k not in self.have: return None
        if k not in self.a: self.a[k] = raw("dtm", (k[0] * C, k[1] * C, k[0] * C + C, k[1] * C + C))
        a = self.a[k]; v = float(a[min(C - 1, int(k[1] * C + C - y)), min(C - 1, int(x - k[0] * C))]); return v if np.isfinite(v) else 0.

def main():
    have = {tuple(map(int, k.split("_"))) for k in json.load(open(cells.OUT / "index.json"))["cells"]}; G = Ground(have); P = []
    for e, t, (x, y) in osm.nodes("node"):
        n = t.get("name")
        if t.get("natural") != "peak" or not n or any((int((x + a) // C), int((y + b) // C)) not in have for a in (-700, 0, 700) for b in (-700, 0, 700)): continue
        # the mark on the map can lie some metres beside the highest point
        z, x, y = max((G.at(x + a, y + b), x + a, y + b) for a in range(-30, 31, 3) for b in range(-30, 31, 3))
        if z >= LOW: P.append((z, n.split(";")[0].split(" - ")[0], x, y))
    H = shapely.STRtree([v[2] for v in pickle.load(open(WORK / "features.pkl", "rb"))["bld"]])
    P.sort(key=lambda q: (q[1] not in SEVEN, -q[0])); out = []; missing = set(SEVEN) - {q[1] for q in P}; assert not missing, missing
    for z, n, x, y in P:
        if n not in SEVEN and any(np.hypot(x - q["p"][0], y - q["p"][1]) < APART for q in out): continue
        best = (-1e9, 0, 0)
        for a in np.arange(0, 2 * np.pi, np.pi / 24):
            s = np.arange(0, 1201, 10.); h = [G.at(x + np.cos(a) * d, y + np.sin(a) * d) for d in s]; k = next((i for i, v in enumerate(h) if v is None or v < 1), len(h)); h = np.array(h[:k], float)
            if len(h) < 20: continue
            f = -np.diff(h) / 10; score = (h[0] - h.min()) - 6 * np.clip(f - .6, 0, 3).sum() * 10 - 4 * np.clip(-f, 0, 3).sum() * 10
            if len(H.query(shapely.LineString([(x, y), (x + np.cos(a) * 80, y + np.sin(a) * 80)]).buffer(1.5), predicate="intersects")): score -= 1000
            if score > best[0]: best = (score, a, h[0] - h.min())
        if best[2] < DROP: continue
        out.append(dict(id="top-" + n.lower().replace(" ", "-"), name=n, p=[round(x, 1), round(y, 1), round(z, 1)], a=round(float(best[1]), 2), drop=round(best[2]), area="The seven mountains" if n in SEVEN else next(k for k, f in AREAS if f(x, y))))
    order = ["The seven mountains"] + [k for k, _ in AREAS]; out.sort(key=lambda q: (order.index(q["area"]), -q["p"][2]))
    for q in out: print(q)
    print(len(out)); (cells.OUT / "tops.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
if __name__ == "__main__": main()
