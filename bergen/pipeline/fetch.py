"""Download every raw input. Resumable: existing files are skipped."""
import io, json, sys, time, urllib.parse, urllib.request
import numpy as np, rasterio
from concurrent.futures import ThreadPoolExecutor, as_completed
import grid
from common import *

HD = "https://hoydedata.no/arcgis/rest/services/%s/ImageServer/exportImage?"
def get(url, path, data=None, tries=5):
    if path.exists() and path.stat().st_size > 500:
        return path
    for i in range(tries):
        try:
            r = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            b = urllib.request.urlopen(r, timeout=240).read()
            if path.suffix == ".tif" and b[:2] not in (b"II", b"MM"):
                raise RuntimeError(b[:300])
            if path.suffix == ".json":
                json.loads(b)
            path.write_bytes(b)
            return path
        except Exception as e:
            print("retry", path.name, repr(e)[:200], flush=True); time.sleep(4 * (i + 1))
    raise SystemExit(f"failed {path}")

def export(svc, x, y, w, h, res):
    q = dict(bbox=f"{ORIGIN[0]+x},{ORIGIN[1]+y},{ORIGIN[0]+x+w},{ORIGIN[1]+y+h}", bboxSR=EPSG, imageSR=EPSG,
             size=f"{round(w/res)},{round(h/res)}", format="tiff", pixelType="F32", noData=-9999,
             interpolation="RSP_BilinearInterpolation", compression="LZ77", f="image")
    r = urllib.request.Request(HD % svc + urllib.parse.urlencode(q), headers={"User-Agent": UA})
    b = urllib.request.urlopen(r, timeout=120).read()
    if b[:2] not in (b"II", b"MM"):
        raise RuntimeError(b[:200])
    with rasterio.open(io.BytesIO(b)) as d:
        a = d.read(1)
    return np.where((a < -500) | ~np.isfinite(a), np.nan, a)

def tile(svc, x, y, w, h, res, depth=0):
    """Export one tile; the server answers 500 for some windows, so split those until they work."""
    for i in range(3 if depth else 2):
        try:
            return export(svc, x, y, w, h, res)
        except Exception as e:
            err = repr(e)[:90]; time.sleep(1.5 * (i + 1))
    if depth >= 3:
        print("gap", svc, x, y, w, h, err, flush=True)
        return np.full((round(h/res), round(w/res)), np.nan, "f4")
    hw, hh = w / 2, h / 2
    a = tile(svc, x, y + hh, hw, hh, res, depth+1); b = tile(svc, x + hw, y + hh, hw, hh, res, depth+1)
    c = tile(svc, x, y, hw, hh, res, depth+1); d = tile(svc, x + hw, y, hw, hh, res, depth+1)
    return np.block([[a, b], [c, d]])

def raster_jobs(svc, name, box, res, px):
    step = int(px * res)
    for x in range(box[0], box[2], step):
        for y in range(box[1], box[3], step):
            w = min(step, box[2] - x); h = min(step, box[3] - y)
            yield svc, x, y, w, h, res, RAW / f"{name}_{x}_{y}.npy"

def get_raster(j):
    svc, x, y, w, h, res, p = j
    if not p.exists():
        np.save(p, tile(svc, x, y, w, h, res).astype("f4"))
    return p

def main():
    ras = []
    ras += raster_jobs("Prosjekt_DOM", "dom025", CORE, 0.25, 1600)
    ras += raster_jobs("Prosjekt_DTM", "dtm05", CORE, 0.5, 1600)
    ras += raster_jobs("NHM_DOM_25832", "dom1", MID, 1, 1000)
    ras += raster_jobs("NHM_DTM_25832", "dtm1", MID, 1, 1000)
    ras += raster_jobs("NHM_DTM_25832", "dtm20", FAR, 20, 500)
    if AREA == "bergen": ras += raster_jobs("NHM_DTM_TOPOBATHY_25832", "bathy2", MID, 2, 1000)
    else: ras += [j for n in ("domx025", "domm025", "domh025") for j in raster_jobs("Prosjekt_DOM", n, grid.SPEC[n][0], 0.25, 1600)] + list(raster_jobs("Prosjekt_DTM", "dtmt05", grid.SPEC["dtmt05"][0], 0.5, 1600))
    jobs = []
    if AREA != "bergen": return run(jobs, ras)     # its map data comes from osm_api.py
    s, w, n, e = OSM_BBOX
    b = f"({s},{w},{n},{e})"
    ov = {
        "bld": f'(way["building"]{b};relation["building"]{b};way["building:part"]{b};relation["building:part"]{b};);out body geom;',
        "way": f'(way["highway"]{b};way["railway"]{b};way["barrier"]{b};way["man_made"]{b};way["aerialway"]{b};way["route"="ferry"]{b};way["power"]{b};);out body geom;',
        "area": f'(way["landuse"]{b};way["leisure"]{b};way["natural"]{b};way["amenity"]{b};way["place"]{b};way["water"]{b};way["area:highway"]{b};relation["landuse"]{b};relation["leisure"]{b};relation["natural"]{b};relation["place"]{b};relation["man_made"]{b};relation["highway"]{b};);out body geom;',
        "node": f'(node["natural"="tree"]{b};node["highway"]{b};node["tourism"]{b};node["historic"]{b};node["man_made"]{b};node["aerialway"]{b};node["amenity"]{b};node["shop"]{b};node["seamark:type"]{b};node["place"]{b};node["natural"="peak"]{b};);out body;',
        "coast": '(way["natural"="coastline"](60.33,5.20,60.46,5.45););out body geom;',
    }
    for k, q in ov.items():
        jobs.append(("https://overpass.openstreetmap.fr/api/interpreter", RAW / f"osm_{k}.json",
                     urllib.parse.urlencode({"data": "[out:json][timeout:180];" + q}).encode()))
    jobs.append(("https://kart.bergen.kommune.no/arcgis/rest/services/Bymiljoetaten/Bytr%C3%A6r/MapServer/0/query?"
                 + urllib.parse.urlencode(dict(where="1=1", geometry=f"{ORIGIN[0]+CORE[0]},{ORIGIN[1]+CORE[1]},{ORIGIN[0]+CORE[2]},{ORIGIN[1]+CORE[3]}",
                   geometryType="esriGeometryEnvelope", inSR=EPSG, outSR=EPSG, outFields="ART,Omkrets,TH,KB,KF,TRE_TYP", f="json", resultRecordCount=2000)), RAW / "citytrees.json"))
    run(jobs, ras)

def run(jobs, ras):
    print(len(jobs), len(ras), "jobs", flush=True)
    t = time.time()
    with ThreadPoolExecutor(3) as e1, ThreadPoolExecutor(8) as e2:
        f = [e1.submit(get, *j) for j in jobs] + [e2.submit(get_raster, j) for j in ras]
        for i, q in enumerate(as_completed(f)):
            p = q.result()
            print(f"{time.time()-t:6.0f}s {i+1}/{len(f)} {p.name} {p.stat().st_size/1e6:.1f} MB", flush=True)
if __name__ == "__main__":
    main()
