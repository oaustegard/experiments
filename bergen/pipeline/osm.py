"""OSM JSON to shapely geometry in the local frame."""
import json
import numpy as np
from pyproj import Transformer
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import linemerge, polygonize, unary_union
from shapely import make_valid
from common import *
_T = Transformer.from_crs(4326, EPSG, always_xy=True)
def proj(lon, lat):
    x, y = _T.transform(lon, lat)
    return np.asarray(x) - ORIGIN[0], np.asarray(y) - ORIGIN[1]
def coords(g):
    g = [p for p in g if p]
    x, y = proj([p["lon"] for p in g], [p["lat"] for p in g])
    return np.column_stack([x, y])
def polys(g):
    if g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    if hasattr(g, "geoms"): return [q for p in g.geoms for q in polys(p)]
    return []
def rel_poly(e):
    out, inn = [], []
    for m in e.get("members", []):
        if m["type"] == "way" and m.get("geometry"):
            c = coords(m["geometry"])
            if len(c) > 1: (inn if m.get("role") == "inner" else out).append(LineString(c))
    def rings(ls):
        if not ls: return []
        return [Polygon(p.exterior) for p in polygonize(unary_union(linemerge(ls) if len(ls) > 1 else ls[0]))]
    o = unary_union(rings(out)) if out else Polygon()
    i = rings(inn)
    return make_valid(o.difference(unary_union(i)) if i else o)
def load(name):
    d = json.load(open(RAW / f"osm_{name}.json"))
    seen = set()
    for e in d["elements"]:
        k = (e["type"], e["id"])
        if k in seen: continue
        seen.add(k); yield e
def areas(name):
    for e in load(name):
        t = e.get("tags", {})
        if e["type"] == "way" and e.get("geometry"):
            c = coords(e["geometry"])
            if len(c) >= 4 and np.allclose(c[0], c[-1]):
                yield e, t, make_valid(Polygon(c))
        elif e["type"] == "relation":
            g = rel_poly(e)
            if not g.is_empty: yield e, t, g
def lines(name):
    for e in load(name):
        if e["type"] == "way" and e.get("geometry"):
            c = coords(e["geometry"])
            if len(c) > 1: yield e, e.get("tags", {}), c
def nodes(name):
    for e in load(name):
        if e["type"] == "node":
            x, y = proj(e["lon"], e["lat"]); yield e, e.get("tags", {}), (float(x), float(y))
