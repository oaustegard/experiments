"""Middle lines, widths and kerbs of every road, drive and paved path, for crisp edges near the camera and for the cars: data/ways/ on the page. The format is in _lib/waytiles.py.

  python3 ways.py        reads raw/osm_ways.parquet, or first fetches it from OpenStreetMap US's Layercake file (about a minute)"""
import json, time
import duckdb, numpy as np, shapely
from common import *
from _lib import waytiles as W
import region
from mapdata import WID, width
F = RAW / "osm_ways.parquet"; COLS = ["highway", "service", "lanes", "sidewalk", "footway", "surface", "oneway", "bridge", "tunnel", "covered", "layer", "width"]
def fetch():
    x0, y0, x1, y1 = region.bounds(); lon, lat = region.unproj([x0, x0, x1, x1], [y0, y1, y0, y1]); t = time.time(); c = duckdb.connect(); c.execute("install httpfs; load httpfs; install spatial; load spatial; set threads=16; set http_timeout=120000; set http_retries=8")
    c.execute(f"""copy (select id, {", ".join(COLS)}, ST_AsWKB(geometry) g from read_parquet('https://data.openstreetmap.us/layercake/highways.parquet') where type = 'way' and bbox.xmin < {max(lon)} and bbox.xmax > {min(lon)} and bbox.ymin < {max(lat)} and bbox.ymax > {min(lat)}) to '{F}.part' (format parquet, compression zstd)"""); Path(f"{F}.part").rename(F); print("fetched in", round(time.time() - t), "s", flush=True)
def main():
    if not F.exists(): fetch()
    keep = {(int(i) * C // W.SIZE, int(j) * C // W.SIZE) for i, j in (k.split("_") for k in json.loads((OUT / "index.json").read_text())["cells"])}
    L, G = [], []
    for r in duckdb.connect().execute(f"select {', '.join(COLS)}, g from '{F}'").fetchall():
        t = {k: v for k, v in zip(COLS, r) if v is not None}; h = t.get("highway"); g = shapely.from_wkb(bytes(r[-1]))
        path = h in ("footway", "cycleway", "pedestrian") or h in ("path", "track") and t.get("surface") in ("asphalt", "concrete", "paved", "paving_stones")
        if g.geom_type != "LineString" or not (h in WID or path) or t.get("footway") == "crossing": continue
        c = np.asarray(g.coords); p = np.column_stack(region.proj(c[:, 0], c[:, 1])); w = width(t); low = t.get("tunnel") not in (None, "no") or str(t.get("layer", "0")).startswith("-"); side = t.get("sidewalk")
        if t.get("oneway") == "-1": p = p[::-1]
        kerb = h not in ("motorway", "trunk", "service", "motorway_link", "trunk_link") and not path and (side in ("both", "left", "right", "yes", "separate") or h in ("residential", "living_street") and side not in ("no", "none"))
        L.append((W.ONE * (t.get("oneway") in ("yes", "1", "-1") or h == "motorway") | W.KERB * kerb | W.TUNNEL * low | W.BRIDGE * (t.get("bridge") not in (None, "no")) | W.MAIN * (h in ("motorway", "trunk", "primary")) | W.SERVICE * (h == "service") | W.FOOT * path, w, p)); G.append(t)
    L = W.kerbs(L, G); print(len(L), "ways,", sum(k & W.KERB > 0 for k, _, _ in L), "with a kerb,", sum(k & W.FOOT > 0 for k, _, _ in L), "paths"); W.write(L, OUT / "ways", keep)
if __name__ == "__main__": main()
