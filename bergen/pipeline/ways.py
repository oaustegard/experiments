"""Middle lines, widths and kerbs of every road, drive and paved path in the whole area of the page, for crisp edges near the camera (shared/kerbs.js) and for the cars
(shared/fleet.js): data/region/ways/ on the page. The format is in _lib/waytiles.py.

  python3 ways.py        raw/ways_*.json from an Overpass server where they are missing, then the tiles"""
import json, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from pyproj import Transformer
from common import *
import region
from _lib import waytiles as W
from ground import WID, FOOT
SERVERS = ("https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter"); C = 2000
PATHS = 'way["highway"~"^(footway|cycleway|pedestrian)$"]({b});way["highway"~"^(path|track)$"]["surface"~"^(asphalt|concrete|paved|paving_stones)$"]({b});'
def fetch(b, kind):
    f = RAW / ("%s_%.3f_%.3f_%.3f_%.3f.json" % (kind, *b)); B = "%f,%f,%f,%f" % b
    if not f.exists():
        q = "[out:json][timeout:50];(" + (f'way["highway"~"^({"|".join(WID)})$"]({B});' if kind == "ways" else PATHS.format(b=B)) + ");out tags geom;"
        for i in range(6):
            try: r = urllib.request.urlopen(urllib.request.Request(SERVERS[i % 2], urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "geodata-fetch/1.0"}), timeout=55).read(); json.loads(r)["elements"]; f.write_bytes(r); break
            except Exception as e: print("again", kind, f.name, repr(e)[:70], flush=True); time.sleep(3)
        else: raise SystemExit("no server answered")
    return json.loads(f.read_bytes())["elements"]
def width(t):
    h = t["highway"]
    if h not in WID: return FOOT[h]
    try: n = float(t.get("lanes", 0))
    except ValueError: n = 0
    return max(3.2 if h == "service" else WID[h], n * 3.3)
def main():
    RAW.mkdir(parents=True, exist_ok=True); cells = [tuple(map(int, k.split("_"))) for k in json.loads((WEB / "data/region/index.json").read_text())["cells"]]; ij = np.array(cells); x0, y0 = ij.min(0) * C; x1, y1 = ij.max(0) * C + C
    back = Transformer.from_crs(EPSG, 4326, always_xy=True); on = Transformer.from_crs(4326, EPSG, always_xy=True); lo, la = back.transform(np.array([x0, x1, x0, x1]) + ORIGIN[0], np.array([y0, y0, y1, y1]) + ORIGIN[1]); w, s, e, n = lo.min(), la.min(), lo.max(), la.max()
    N = 4; J = [((s + (n - s) * j / N, w + (e - w) * i / 2, s + (n - s) * (j + 1) / N, w + (e - w) * (i + 1) / 2), k) for k in ("ways", "paths") for j in range(N) for i in range(2)]; A = {}
    with ThreadPoolExecutor(3) as ex:
        for E in ex.map(lambda q: fetch(*q), J):
            for q in E: A[q["id"]] = q
    keep = {(i * C // W.SIZE, j * C // W.SIZE) for i, j in cells} | {(i, j) for q in region.HERO.values() for b in q for i in range(int(b[0] // W.SIZE), int(b[2] // W.SIZE) + 1) for j in range(int(b[1] // W.SIZE), int(b[3] // W.SIZE) + 1)}; L, G = [], []
    for _, q in sorted(A.items()):
        t = q["tags"]; h = t["highway"]; path = h not in WID
        if t.get("area") == "yes" or t.get("indoor") == "yes" or t.get("footway") == "crossing" or len(q["geometry"]) < 2: continue
        c = np.array([(g["lon"], g["lat"]) for g in q["geometry"]]); x, y = on.transform(c[:, 0], c[:, 1]); p = np.column_stack([x - ORIGIN[0], y - ORIGIN[1]]); low = t.get("tunnel") not in (None, "no") or t.get("layer", "0").startswith("-")
        if t.get("oneway") == "-1": p = p[::-1]
        kerb = h not in ("motorway", "trunk", "service", "motorway_link", "trunk_link") and not path and t.get("sidewalk") in ("both", "left", "right", "yes", "separate")
        L.append((W.ONE * (t.get("oneway") in ("yes", "1", "-1") or h == "motorway" or t.get("junction") == "roundabout") | W.KERB * kerb | W.TUNNEL * low | W.BRIDGE * (t.get("bridge") not in (None, "no")) | W.MAIN * (h in ("motorway", "trunk", "primary")) | W.SERVICE * (h == "service") | W.FOOT * path, width(t), p)); G.append(t)
    L = W.kerbs(L, G); print(len(L), "ways,", sum(k & W.KERB > 0 for k, _, _ in L), "with a kerb,", sum(k & W.FOOT > 0 for k, _, _ in L), "paths"); W.write(L, WEB / "data/region/ways", keep)
if __name__ == "__main__": main()
