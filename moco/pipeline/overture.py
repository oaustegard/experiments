"""The map: buildings, roads, water, land use, trees and place names from Overture Maps, cut to the region.

  python3 overture.py      raw/ov_*.parquet, and raw/home.wkb, the outline of Maryland and the District"""
import sys, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq, shapely
from common import *
import region
REL = "overturemaps-us-west-2/release/2026-12-16.0/"
KIND = dict(building=("buildings", ["id", "names", "sources", "level", "height", "min_height", "is_underground", "num_floors", "subtype", "class", "facade_color", "roof_color", "roof_shape", "geometry", "has_parts", "bbox"]),
            building_part=("buildings", None), segment=("transportation", ["id", "names", "subtype", "class", "subclass", "subclass_rules", "connectors", "road_surface", "road_flags", "rail_flags", "width_rules", "level_rules", "access_restrictions", "speed_limits", "routes", "sources", "geometry", "bbox"]),
            infrastructure=("base", None), land_use=("base", None), water=("base", None), land=("base", None), place=("places", ["id", "names", "categories", "confidence", "geometry", "bbox"]), division=("divisions", None), division_area=("divisions", ["id", "names", "subtype", "class", "region", "geometry", "bbox"]))
def get(ty):
    p = RAW / f"ov_{ty}.parquet"; t = time.time()
    if p.exists(): return f"{ty} there"
    x0, y0, x1, y1 = region.bounds(); lon, lat = region.unproj([x0 - 1500, x0 - 1500, x1 + 1500, x1 + 1500], [y0 - 1500, y1 + 1500, y0 - 1500, y1 + 1500]); b = min(lon), min(lat), max(lon), max(lat); f = lambda k: pc.field("bbox", k); th, cols = KIND[ty]
    d = ds.dataset(REL + f"theme={th}/type={ty}/", filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"), format="parquet"); q = d.to_table(columns=cols, filter=(f("xmin") < b[2]) & (f("xmax") > b[0]) & (f("ymin") < b[3]) & (f("ymax") > b[1])); pq.write_table(q, str(p) + ".part", compression="zstd"); Path(str(p) + ".part").rename(p); return f"{ty} {len(q)} {p.stat().st_size / 1e6:.0f} MB {time.time() - t:.0f}s"
if __name__ == "__main__":
    with ThreadPoolExecutor(5) as ex:
        for r in ex.map(get, sys.argv[1:] or KIND): print(r, flush=True)
    a = pq.read_table(RAW / "ov_division_area.parquet").to_pandas(); a = a[(a.subtype == "region") & a.region.isin(["US-MD", "US-DC"]) & (a["class"] == "land")]; x0, y0, x1, y1 = region.bounds(); g = shapely.union_all([shapely.make_valid(shapely.transform(shapely.from_wkb(w), lambda c: np.column_stack(region.proj(c[:, 0], c[:, 1])))) for w in a.geometry]).intersection(shapely.box(x0 - 3000, y0 - 3000, x1 + 3000, y1 + 3000)); (RAW / "home.wkb").write_bytes(shapely.to_wkb(g)); print("home", round(g.area / 1e6), "km2 from", list(a.region))
