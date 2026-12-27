"""Road heights from NVDB, the national road database of Statens vegvesen (NLOD), for the squares of region.py that are published.

  python3 nvdb.py PAGE OUT.pkl        list of dict(p = points x, y, z in the local frame, medium = "" on the ground, "L" on a bridge, "U" below ground, kind, ref, id, foot = a foot or cycle way)

The answers are kept in OUT.d, one file a square, so that a second run goes on where the first one stopped. Heights are NN2000, like those of the survey."""
import json, pickle, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from pyproj import Transformer
from common import EPSG, ORIGIN, UA
API = "https://nvdbapiles.atlas.vegvesen.no/vegnett/api/v4/veglenkesekvenser/segmentert"; C = 2000
TO, BACK = Transformer.from_crs(EPSG, 25833, always_xy=True), Transformer.from_crs(25833, EPSG, always_xy=True)      # the service reads its box in zone 33
FOOT, SKIP = ("Gang- og sykkelveg", "Sykkelveg", "Gangveg"), ("Fortau", "Gangfelt", "Trapp", "Gågate", "Bilferje", "Passasjerferje")
def ask(url):
    for i in range(9):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"X-Client": "geodata-fetch", "User-Agent": UA, "Accept": "application/json"}), timeout=60))
        except Exception as e: err = repr(e); time.sleep(1 + 2 * i)
    raise SystemExit(f"{url}: {err}")
def square(ij, keep):
    f = keep / ("%d_%d.json" % ij)
    if f.exists(): return json.loads(f.read_text())
    x, y = TO.transform([ORIGIN[0] + ij[0] * C + a for a in (0, C, 0, C)], [ORIGIN[1] + ij[1] * C + b for b in (0, 0, C, C)]); out = []
    url = API + "?" + urllib.parse.urlencode(dict(kartutsnitt="%.0f,%.0f,%.0f,%.0f" % (min(x), min(y), max(x), max(y)), srid=5973, antall=1000))
    while url:
        r = ask(url); out += [dict(wkt=o["geometri"]["wkt"], medium=o["geometri"].get("medium") or o.get("medium") or "", kind=o.get("typeVeg", ""), ref=o.get("vegsystemreferanse", {}).get("kortform", ""), id=o["kortform"], level=o.get("detaljnivå", "")) for o in r["objekter"]]
        n = r["metadata"]; url = n["neste"]["href"] if n.get("returnert", 0) >= 1000 and n.get("neste") else None
    f.write_text(json.dumps(out)); return out
def main():
    keep = Path(sys.argv[2]).with_suffix(".d"); keep.mkdir(exist_ok=True, parents=True); names = [tuple(map(int, p.name.split(".")[0].split("_"))) for p in (Path(sys.argv[1]) / "data/region").glob("*_*.bin.gz")]; names = sorted(set(names) | {(-5, -2), (-3, 0), (-4, 0)}); R, t = {}, time.time()
    with ThreadPoolExecutor(3) as ex:
        for k, r in enumerate(ex.map(lambda q: square(q, keep), names)):
            for o in r:
                if o["kind"] in SKIP or " Z" not in o["wkt"]: continue
                a = np.array([[float(v) for v in q.split()] for q in o["wkt"].split("(")[1].rstrip(")").split(",")]); x, y = BACK.transform(a[:, 0], a[:, 1]); R[o["id"], o["medium"], len(a)] = dict(p=np.column_stack([np.array(x) - ORIGIN[0], np.array(y) - ORIGIN[1], a[:, 2]]), medium=o["medium"], kind=o["kind"], ref=o["ref"], id=o["id"], level=o["level"], foot=o["kind"] in FOOT)
            if k % 20 == 0: print(k + 1, "of", len(names), len(R), "pieces", f"{time.time() - t:.0f}s", flush=True)
    pickle.dump(list(R.values()), open(sys.argv[2], "wb")); print(len(R), "pieces")
main()
