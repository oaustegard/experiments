"""OpenStreetMap by plain map calls, for when no Overpass server answers: fetches OSM_BBOX in tiles and writes the same osm_*.json files as fetch.py."""
import json, time, urllib.error, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from common import *

API = "https://api.openstreetmap.org/api/0.6/"
def get(path, name):
    p = RAW / "osm_tiles" / name; p.parent.mkdir(exist_ok=True)
    if p.exists(): return p
    for i in range(5):
        try:
            b = urllib.request.urlopen(urllib.request.Request(API + path, headers={"User-Agent": UA}), timeout=120).read(); ET.fromstring(b); p.write_bytes(b); return p
        except urllib.error.HTTPError as e:
            if e.code in (400, 404, 410): return None      # 400: more than 50,000 nodes in the box
            print("retry", name, e.code, flush=True); time.sleep(10 * (i + 1))
        except Exception as e:
            print("retry", name, repr(e)[:90], flush=True); time.sleep(5 * (i + 1))
    raise SystemExit(f"failed {name}")
def tile(w, s, e, n):
    p = get(f"map?bbox={w:.5f},{s:.5f},{e:.5f},{n:.5f}", f"{w:.5f}_{s:.5f}_{e:.5f}_{n:.5f}.osm")
    if p: return [p]
    x, y = (w + e) / 2, (s + n) / 2
    return [q for b in ((w, s, x, y), (x, s, e, y), (w, y, x, n), (x, y, e, n)) for q in tile(*b)]
def main(nx=6, ny=6):
    s, w, n, e = OSM_BBOX; dx, dy = (e - w) / nx, (n - s) / ny; N, W, R = {}, {}, {}
    def read(p):
        for q in ET.parse(p).getroot():
            if q.tag not in ("node", "way", "relation"): continue
            t = {g.get("k"): g.get("v") for g in q.findall("tag")}; i = int(q.get("id"))
            if q.tag == "node": N[i] = (float(q.get("lat")), float(q.get("lon")), t)
            elif q.tag == "way": W[i] = ([int(d.get("ref")) for d in q.findall("nd")], t)
            else: R[i] = ([(m.get("type"), int(m.get("ref")), m.get("role")) for m in q.findall("member")], t)
    with ThreadPoolExecutor(2) as ex:
        for ps in ex.map(lambda b: tile(*b), [(w + i * dx, s + j * dy, w + (i + 1) * dx, s + (j + 1) * dy) for i in range(nx) for j in range(ny)]):
            for p in ps: read(p)
    AREAS = ("landuse", "leisure", "natural", "man_made", "highway", "building", "building:part")
    # a map call returns a relation without the members that lie outside the box
    todo = [i for i, (m, t) in R.items() if any(k in t for k in AREAS) and t.get("type") in ("multipolygon", "building") and any(a == "way" and r not in W for a, r, _ in m)]
    print(len(N), "nodes", len(W), "ways", len(R), "relations,", len(todo), "to complete", flush=True)
    for i in todo:
        p = get(f"relation/{i}/full", f"rel_{i}.osm")
        if p: read(p)
    geom = lambda ids: [dict(lat=N[k][0], lon=N[k][1]) for k in ids if k in N]
    way = lambda i: dict(type="way", id=i, tags=W[i][1], nodes=W[i][0], geometry=geom(W[i][0]))
    rel = lambda i: dict(type="relation", id=i, tags=R[i][1], members=[dict(type=a, ref=r, role=o, **(dict(geometry=geom(W[r][0])) if a == "way" and r in W else {})) for a, r, o in R[i][0]])
    node = lambda i: dict(type="node", id=i, lat=N[i][0], lon=N[i][1], tags=N[i][2])
    def pick(name, ways=(), rels=(), nodes=()):
        has = lambda t, ks: any((k in t if isinstance(k, str) else t.get(k[0]) == k[1]) for k in ks)
        el = [way(i) for i in sorted(W) if has(W[i][1], ways)] + [rel(i) for i in sorted(R) if has(R[i][1], rels)] + [node(i) for i in sorted(N) if has(N[i][2], nodes)]
        (RAW / f"osm_{name}.json").write_text(json.dumps(dict(elements=el))); print(name, len(el), flush=True)
    pick("bld", ("building", "building:part"), ("building", "building:part"))
    pick("way", ("highway", "railway", "barrier", "man_made", "aerialway", ("route", "ferry"), "power"))
    pick("area", ("landuse", "leisure", "natural", "amenity", "place", "water", "area:highway", "man_made", "bridge:support"), ("landuse", "leisure", "natural", "man_made", "highway"))
    pick("node", nodes=(("natural", "tree"), "highway", "tourism", "historic", "man_made", "aerialway", "amenity", "shop", "seamark:type", "place", ("natural", "peak"), "power"))
    pick("coast", (("natural", "coastline"),))
if __name__ == "__main__": main()
