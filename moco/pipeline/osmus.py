"""OpenStreetMap's own tags for the roads, which Overture leaves out: lane counts, sidewalks, lighting. From OpenStreetMap US's Layercake files, read in part over HTTPS.

  python3 osmus.py        raw/osm_highways.parquet: OSM way number, highway, service, lanes, sidewalk, lit, surface, width, cycleway, oneway"""
import time
import duckdb
from common import *
import region
x0, y0, x1, y1 = region.bounds(); lon, lat = region.unproj([x0, x0, x1, x1], [y0, y1, y0, y1]); t = time.time(); c = duckdb.connect(); c.execute("install httpfs; load httpfs; set threads=16; set http_timeout=120000; set http_retries=8; set enable_progress_bar=false")
n = c.execute(f"""copy (select id, highway, service, lanes, sidewalk, lit, surface, width, "cycleway:left" cl, "cycleway:right" cr, cycleway, oneway, maxspeed from read_parquet('https://data.openstreetmap.us/layercake/highways.parquet')
  where type = 'way' and bbox.xmin < {max(lon)} and bbox.xmax > {min(lon)} and bbox.ymin < {max(lat)} and bbox.ymax > {min(lat)}) to '{RAW / "osm_highways.parquet"}' (format parquet, compression zstd)""").fetchone(); print(n, "ways", f"{time.time() - t:.0f}s")
