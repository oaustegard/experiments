"""OpenStreetMap for the whole region from a regional extract, as the same osm_*.json files as fetch.py, cut to WIDE's land part.

  AREA=region python3 osm_pbf.py HORDALAND.osm.pbf      (https://download.openstreetmap.fr/extracts/europe/norway/hordaland-latest.osm.pbf)"""
import json, sys
import osmium
from pyproj import Transformer
from common import *
AREAS = ("landuse", "leisure", "natural", "man_made", "highway", "building", "building:part", "place", "water")
PICK = dict(
    bld=(("building", "building:part"), ("building", "building:part"), ()),
    way=(("highway", "railway", "barrier", "man_made", "aerialway", ("route", "ferry"), "power"), (), ()),
    area=(("landuse", "leisure", "natural", "amenity", "place", "water", "area:highway", "man_made", "bridge:support"), ("landuse", "leisure", "natural", "man_made", "highway", "place", "water"), ()),
    node=((), (), (("natural", "tree"), "highway", "tourism", "historic", "man_made", "aerialway", "amenity", "shop", "seamark:type", "place", ("natural", "peak"), "power")),
    coast=((("natural", "coastline"),), (), ()))
has = lambda t, ks: any((k in t if isinstance(k, str) else t.get(k[0]) == k[1]) for k in ks)

def main(path):
    import region
    T = Transformer.from_crs(EPSG, 4326, always_xy=True); x0, y0, x1, y1 = region.BOX
    c = [T.transform(ORIGIN[0] + x, ORIGIN[1] + y) for x in (x0, x1) for y in (y0, y1)]
    W, E, S, N = min(p[0] for p in c), max(p[0] for p in c), min(p[1] for p in c), max(p[1] for p in c); print("box", W, S, E, N)
    # relations first: their members are needed whole, wherever they lie
    R = {}
    for r in osmium.FileProcessor(path, osmium.osm.RELATION):
        t = dict(r.tags)
        if t.get("type") in ("multipolygon", "building") and any(k in t for k in AREAS): R[r.id] = (t, [(m.type, m.ref, m.role) for m in r.members])
    need = {ref for t, ms in R.values() for ty, ref, ro in ms if ty == "w"}
    ways, nodes = {}, []
    for o in osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations():
        if o.is_node():
            if len(o.tags) and W < o.lon < E and S < o.lat < N:
                t = dict(o.tags)
                if has(t, PICK["node"][2]): nodes.append(dict(type="node", id=o.id, lat=round(o.lat, 7), lon=round(o.lon, 7), tags=t))
        elif len(o.tags) or o.id in need:
            g = [(n.lon, n.lat, n.ref) for n in o.nodes if n.location.valid()]
            if len(g) < 2: continue
            hit = any(W < a < E and S < b < N for a, b, _ in g)
            if hit or o.id in need: ways[o.id] = (dict(o.tags), g, hit)
    geom = lambda g: [dict(lat=round(b, 7), lon=round(a, 7)) for a, b, _ in g]
    out = {k: [] for k in PICK}
    for i, (t, g, hit) in ways.items():
        if not hit: continue
        for k, (w, r, n) in PICK.items():
            if w and has(t, w): out[k].append(dict(type="way", id=i, tags=t, nodes=[c for _, _, c in g], geometry=geom(g)))
    for i, (t, ms) in R.items():
        if not any(ty == "w" and ref in ways and ways[ref][2] for ty, ref, ro in ms): continue
        for k, (w, r, n) in PICK.items():
            if r and has(t, r): out[k].append(dict(type="relation", id=i, tags=t, members=[dict(type="way", ref=ref, role=ro, **(dict(geometry=geom(ways[ref][1])) if ref in ways else {})) for ty, ref, ro in ms if ty == "w"]))
    out["node"] = nodes
    for k, el in out.items():
        (RAW / f"osm_{k}.json").write_text(json.dumps(dict(elements=el))); print(k, len(el), round((RAW / f"osm_{k}.json").stat().st_size / 1e6, 1), "MB", flush=True)
if __name__ == "__main__": main(sys.argv[1])
