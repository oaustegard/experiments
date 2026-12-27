"""Rasters for every block, north row first. Run overture.py first, because the outline of Maryland and the District decides which blocks there are.

  python3 rasters.py dtm      raw/dtm_I_J.npy, bare ground in metres every metre: USGS 3DEP, Maryland 2025, then Frederick County 2021 and Virginia 2022 where that has no data
  python3 rasters.py dc       raw/dc_I_J.npy, surface minus ground every metre inside the District, from its own models of 2024; their ground fills the gaps in raw/dtm_I_J.npy, so run dtm first
  python3 rasters.py wide     raw/wide.npy, ground every 10 m over region.WIDE: USGS 1/3 arc-second
  python3 rasters.py sat      raw/s2.npy, Sentinel-2 at 10 m over region.WIDE: red, green, blue, near infrared in early June, then red and near infrared before the leaves are out
  python3 rasters.py leaf     raw/leaf_I_J.npy, canopy height every metre from Meta and the World Resources Institute (satellite pictures), for blocks the laser survey does not cover
  python3 rasters.py dom [i,j ...]      raw/dom_I_J.npy, height above ground every half metre, raw/rof_I_J.npy, the same from the last returns alone, for roofs under trees (3DEP), and raw/veg_I_J.npy; needs lidar.py, dtm and dc"""
import io, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import cv2, numpy as np, rasterio, shapely
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from rasterio.windows import Window
from shapely.geometry import box
from common import *
import region

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="6", GDAL_HTTP_RETRY_DELAY="2", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MULTIRANGE="YES", GDAL_CACHEMAX="256")
S3 = "/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/"
SETS = area.DTM
B = lambda: region.candidates()
def save(p, a): q = p.with_suffix(".part.npy"); np.save(q, a); q.rename(p)
def tries(f, n=5):
    for k in range(n):
        try: return f()
        except Exception as e:
            if k == n - 1: raise
            time.sleep(2 ** k)
def dtm_one(k):
    i, j = k; p = RAW / f"dtm_{i}_{j}.npy"
    if p.exists(): return 0.
    X, Y = int(ORIGIN[0]) + i * C, int(ORIGIN[1]) + j * C; a = np.full((C, C), np.nan, "f4")
    for s in SETS:
        for tx in range((X - 10) // 10000, (X + C + 10) // 10000 + 1):
            for ty in range((Y - 10) // 10000 + 1, (Y + C + 10) // 10000 + 2):       # a tile is named after its north-west corner
                if not np.isnan(a).any(): continue
                def read():
                    try: d = rasterio.open(f"{S3}1m/Projects/{s}/TIFF/" + area.DTM_NAME.format(x=tx, y=ty, s=s))
                    except rasterio.errors.RasterioIOError as e:
                        if "404" in str(e) or "not recognized" in str(e) or "does not exist" in str(e): return None
                        raise
                    with d:
                        c, r = round(X - d.transform.c), round(d.transform.f - (Y + C)); c0, r0, c1, r1 = max(c, 0), max(r, 0), min(c + C, d.width), min(r + C, d.height)
                        if c1 <= c0 or r1 <= r0: return None
                        q = d.read(1, window=Window(c0, r0, c1 - c0, r1 - r0)); return np.where(q == d.nodata, np.nan, q), r0 - r, c0 - c
                got = tries(read)
                if got: q, r, c = got; v = a[r:r + q.shape[0], c:c + q.shape[1]]; v[np.isnan(v)] = q[np.isnan(v)]
    save(p, a); return float(np.isnan(a).mean())
OFF = {}
def dc_shape():
    import pyarrow.parquet as pq
    a = pq.read_table(RAW / "ov_division_area.parquet").to_pandas(); a = a[(a.subtype == "region") & (a.region == "US-DC")]; return shapely.transform(shapely.from_wkb(a.geometry.iloc[0]), lambda c: np.column_stack(region.proj(c[:, 0], c[:, 1])))
def dc_one(k):
    i, j = k; p = RAW / f"dc_{i}_{j}.npy"
    if p.exists(): return 0.
    X, Y = ORIGIN[0] + i * C, ORIGIN[1] + j * C
    def get(s):
        q = dict(bbox=f"{X},{Y},{X + C},{Y + C}", bboxSR=EPSG, imageSR=EPSG, size=f"{C},{C}", format="tiff", pixelType="F32", interpolation="RSP_BilinearInterpolation", f="image")
        with rasterio.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(f"https://imagery.dcgis.dc.gov/dcgis/rest/services/Lidar/{s}/ImageServer/exportImage?" + urllib.parse.urlencode(q), headers={"User-Agent": UA}), timeout=120).read())) as d: z = d.read(1); return np.where((z < -50) | (z > 600), np.nan, z)
    g = tries(lambda: get("Hydro_Enforced_DTM_2024")); a = tries(lambda: get("DSM_2024")) - g; f = RAW / f"dtm_{i}_{j}.npy"; d = np.load(f); m = np.isfinite(d) & np.isfinite(g); OFF[k] = float(np.median((g - d)[m])) if m.sum() > 5e4 else None; save(f, np.where(np.isfinite(d), d, g).astype("f4")); save(p, a.astype("f4")); return float((np.isnan(a) | np.isnan(np.load(f))).mean())
def each(f, K, n):
    t = time.time(); bad = []
    with ThreadPoolExecutor(n) as ex:
        for q, (k, v) in enumerate(zip(K, ex.map(f, K))):
            if v > .02: bad.append((*k, round(v, 2)))
            if q % 100 == 99: print(q + 1, "of", len(K), f"{time.time() - t:.0f}s", flush=True)
    print(f.__name__, len(K), "blocks", f"{time.time() - t:.0f}s; share without data above 2% in", len(bad), bad[:60], flush=True)
def onto(paths, res, dtype="f4", how=Resampling.bilinear):
    x0, y0, x1, y1 = region.WIDE; T = from_origin(ORIGIN[0] + x0, ORIGIN[1] + y1, res, res); out = np.full(((y1 - y0) // res, (x1 - x0) // res), np.nan, "f4")
    for u in paths:
        def one():
            with rasterio.open(u) as d:
                a = np.full(out.shape, np.nan, "f4"); reproject(rasterio.band(d, 1), a, dst_transform=T, dst_crs=EPSG, dst_nodata=np.nan, src_nodata=d.nodata, resampling=how, num_threads=4); return a
        a = tries(one); out = np.where(np.isnan(out), a, out)
    return out
def wide(): a = onto([f"{S3}13/TIFF/current/{n}/USGS_13_{n}.tif" for n in area.THIRD], 10, how=Resampling.average); save(RAW / "wide.npy", a); print("wide", a.shape, np.nanpercentile(a, [0, 50, 100]), "no data", np.isnan(a).mean())
GREEN, BARE = area.GREEN, area.BARE
def sat():
    def url(s, b): u = s.split("_"); return f"/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/{int(u[1][:2])}/{u[1][2]}/{u[1][3:]}/{u[2][:4]}/{int(u[2][4:6])}/{s}/{b}.tif"
    with ThreadPoolExecutor(6) as ex: A = list(ex.map(lambda q: onto([url(s, q[1]) for s in q[0]], 10), [(GREEN, "B04"), (GREEN, "B03"), (GREEN, "B02"), (GREEN, "B08"), (BARE, "B04"), (BARE, "B08")]))
    a = np.stack(A, -1); print("sat", a.shape, "no data", np.isnan(a).mean((0, 1)).round(4), "middle", np.nanmedian(a, (0, 1))); save(RAW / "s2.npy", np.nan_to_num(a, nan=0).clip(0, 65535).astype("u2"))
def quad(lon, lat, z=9):
    n = 2 ** z; x = int((lon + 180) / 360 * n); y = int((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n); return "".join(str((x >> b & 1) + 2 * (y >> b & 1)) for b in range(z - 1, -1, -1))
def leaf_one(k):
    i, j = k; p = RAW / f"leaf_{i}_{j}.npy"
    if p.exists(): return 0.
    T = from_origin(ORIGIN[0] + i * C, ORIGIN[1] + j * C + C, 1, 1); out = np.full((C, C), np.nan, "f4")
    for q in {quad(*region.unproj(i * C + a, j * C + b)) for a in (0, C) for b in (0, C)}:
        def one():
            with rasterio.open(f"/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{q}.tif") as d: a = np.full((C, C), np.nan, "f4"); reproject(rasterio.band(d, 1), a, dst_transform=T, dst_crs=EPSG, dst_nodata=np.nan, src_nodata=255, resampling=Resampling.bilinear); return a
        a = tries(one); out = np.where(np.isnan(out), a, out)
    save(p, out.astype("f2")); return float(np.isnan(out).mean())
def dom_one(k):
    import lidar
    i, j = k; p = RAW / f"dom_{i}_{j}.npy"
    if p.exists(): return 0.
    x0, y0 = i * C, j * C; low = np.full((C, C), np.nan, "f4"); veg = np.zeros((C, C), "u1"); w = box(x0, y0, x0 + C, y0 + C); dtm = np.load(RAW / f"dtm_{i}_{j}.npy"); up = lambda a: np.repeat(np.repeat(a, 2, 0), 2, 1); kinds = (False, True) if area.LIDAR == "3dep" else (False,); tops = [np.full((2 * C, 2 * C), np.nan, "f4") for _ in kinds]
    for _, name, _, b in TILES:
        if not w.intersects(box(*b)): continue
        for last, top in zip(kinds, tops):
            (a0, b0, a1, b1), t, l, v = lidar.load(RAW / "las" / f"{name}.npz", last); u0, u1, v0, v1 = max(x0, a0), min(x0 + C, a1), max(y0, b0), min(y0 + C, b1)
            if u1 <= u0 or v1 <= v0: continue
            d = np.s_[y0 + C - v1:y0 + C - v0, u0 - x0:u1 - x0]; s = np.s_[b1 - v1:b1 - v0, u0 - a0:u1 - a0]; D, S = [np.s_[2 * q[0].start:2 * q[0].stop, 2 * q[1].start:2 * q[1].stop] for q in (d, s)]; top[D] = np.fmax(top[D], t[S]); low[d] = np.where(np.isnan(low[d]), l[s], low[d]); veg[d] = np.maximum(veg[d], v[s])
    # height above the ground of the same survey; where that has no ground return (under a building or a bridge) the ground of the elevation model.
    # The county's survey of 2018 lies 1.2 to 1.4 m lower than that model, so there the model is brought down by the difference in this block.
    d = low - dtm; d = d[np.isfinite(d)]; d = 0. if area.LIDAR != "noaa" else float(np.median(d)) if len(d) > 2000 else -1.32
    g = up(np.where(np.isnan(low), dtm + d, low)); out = []
    for top in tops:
        # half metres without a return take the mean of their neighbours, as long as those are not all empty
        have = ~np.isnan(top); h = top - g; n = cv2.blur(have.astype("f4"), (3, 3)); m = cv2.blur(np.where(have & np.isfinite(h), h, 0).astype("f4"), (3, 3)) / np.maximum(n, 1e-6); out.append(np.where(have & np.isfinite(h), h, np.where(n > .1, m, np.nan)))
    h = out[0]; have = ~np.isnan(tops[0]); q = RAW / f"dc_{i}_{j}.npy"
    if q.exists():
        a = np.load(q); a = np.where(DC(i, j), a, np.nan); u = cv2.resize(np.nan_to_num(a), None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR); h = np.where(up(np.isfinite(a)), u, h)
    q = RAW / f"leaf_{i}_{j}.npy"
    if q.exists(): h = np.where(np.isnan(h) & (cv2.blur(have.astype("f4"), (41, 41)) < .02), up(np.load(q).astype("f4")), h)
    if len(out) > 1: save(RAW / f"rof_{i}_{j}.npy", out[1].astype("f2"))
    save(RAW / f"veg_{i}_{j}.npy", veg); save(p, h.astype("f2")); return float(np.isnan(h).mean())
def DC(i, j):
    from rasterio import features
    g = DCS.intersection(box(i * C, j * C, i * C + C, j * C + C)); return features.rasterize([g], (C, C), transform=from_origin(i * C, j * C + C, 1, 1)).astype(bool) if not g.is_empty else np.zeros((C, C), bool)
if __name__ == "__main__":
    pick = [tuple(map(int, a.split(","))) for a in sys.argv[1:] if "," in a]
    for c in sys.argv[1:]:
        if "," in c: continue
        t = time.time(); K = pick or B()
        if c == "dtm": each(dtm_one, K, 16)
        elif c == "leaf":
            import lidar
            cov = shapely.union_all([box(*q[3]) for q in lidar.tiles()] + ([dc_shape()] if area.CITY_DOM else [])); each(leaf_one, [k for k in K if box(k[0] * C, k[1] * C, k[0] * C + C, k[1] * C + C).difference(cov).area > 2e4], 12)
        elif c == "dc": s = dc_shape(); each(dc_one, [k for k in K if s.intersects(box(k[0] * C, k[1] * C, k[0] * C + C, k[1] * C + C))], 6); v = [q for q in OFF.values() if q is not None]; print("the District's ground minus the national one, medians of", len(v), "blocks that have both:", np.round(v, 2).tolist())
        elif c == "dom":
            import lidar
            TILES = lidar.tiles(); DCS = dc_shape() if area.CITY_DOM else None; bad = []
            done = {q.stem for q in (RAW / "las").glob("*.npz")}; miss = {q[1] for q in TILES} - done; T = [(q[1], box(*q[3])) for q in TILES if q[1] in miss]; late = [k for k in K if any(g.intersects(box(k[0] * C, k[1] * C, k[0] * C + C, k[1] * C + C)) for _, g in T)]; K = [k for k in K if k not in late]; print(len(K), "blocks have all their tiles,", len(late), "still wait for some", flush=True)
            with Pool(4) as p:
                for q, (k, v) in enumerate(zip(K, p.imap(dom_one, K, chunksize=4))):
                    if v > .5: bad.append((*k, round(v, 2)))
                    if q % 100 == 99: print(q + 1, f"{time.time() - t:.0f}s", flush=True)
            print("mostly without a surface:", len(bad), bad)
        else: dict(wide=wide, sat=sat)[c]()
        print(c, f"{time.time() - t:.0f}s", flush=True)
