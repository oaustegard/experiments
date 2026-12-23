"""Everything outside the two detailed squares, as 2 km cells: the parts of Bergen around the centre and north to Nordhordlandsbrua,
Holsnøy, and the rest of Alver municipality. Cell (i, j) covers x 2000 i to 2000 i + 2000 and y 2000 j to 2000 j + 2000 in the local frame.

  AREA=region python3 region.py      download the municipal border, the 1 m survey models, 20 m heights and the satellite pictures"""
import json, time, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
import numpy as np
from shapely.affinity import translate
from shapely.geometry import box, shape
from shapely.ops import unary_union
from common import *

C = 2000
# The detailed squares, which the cells leave out. Flatøy's also takes in the hill Håøy and the south end of the bridge.
HERO = dict(bergen=[(-1500, -1700, 1700, 1500)], flatoy=[(-3300, 13960, -100, 17160), (-4060, 16620, -2540, 17560)])
HEROES = unary_union([box(*b) for q in HERO.values() for b in q])
RING = (-4000, -4000, 6000, 4000)           # around the centre: Laksevåg, Landås, Ulriken, Sandviken
SOUTH = (-8000, -6000, 4000, 0)             # Løvstakken, Damsgårdsfjellet and Lyderhorn, whole
CORRIDOR = (-6000, 2000, 10000, 14000)      # Bergen north of it: Eidsvåg, Åsane, Salhus, Hylkje
WIDE = (-36000, -20000, 32000, 60000)       # the coarse hills around everything
BOX = (-29000, -7500, 25000, 52500)         # what is taken from the map: every cell and a margin
SCENES = ["20250323", "20250405", "20240316", "20230401", "20220401", "20190407"]      # before the leaves come out
BARE = {("KN", d): i for d, i in zip(SCENES, ["S2A_32VKN_20250323_1_L2A", "S2B_32VKN_20250405_0_L2A", "S2A_32VKN_20240316_0_L2A", "S2A_32VKN_20230401_0_L2A", "S2B_32VKN_20220401_0_L2A", "S2B_32VKN_20190407_0_L2A"])}
BARE |= {("LN", d): f"{s}_32VLN_{d}_0_L2A" for d, s in zip(SCENES, ("S2B", "S2B", "S2A", "S2A", "S2B", "S2B"))}

def alver():
    p = RAW / "alver.json"
    if not p.exists():
        r = urllib.request.Request("https://api.kartverket.no/kommuneinfo/v1/kommuner/4631/omrade?utkoordsys=25832", headers={"User-Agent": UA})
        p.write_bytes(urllib.request.urlopen(r, timeout=60).read())
    return translate(shape(json.loads(p.read_text())["omrade"]), -ORIGIN[0], -ORIGIN[1]).buffer(0)

def candidates():
    """Cells that touch Alver or lie in the three rectangles, before anyone has looked for land in them."""
    A = alver(); out = []; x0, y0, x1, y1 = [int(v // C) for v in A.bounds]
    inside = lambda b, i, j: b[0] <= i * C < b[2] and b[1] <= j * C < b[3]
    for i in range(min(x0, CORRIDOR[0] // C), x1 + 1):
        for j in range(SOUTH[1] // C, y1 + 1):
            if inside(RING, i, j) or inside(SOUTH, i, j) or inside(CORRIDOR, i, j) or A.intersection(box(i * C, j * C, i * C + C, j * C + C)).area > 2e4: out.append((i, j))
    return out

def heights():
    import fetch
    jobs = [(svc, i * C, j * C, C, C, 1, RAW / f"{n}_{i}_{j}.npy") for i, j in candidates() for svc, n in (("NHM_DOM_25832", "dom"), ("NHM_DTM_25832", "dtm"))]
    jobs += list(fetch.raster_jobs("NHM_DTM_25832", "wide20", WIDE, 20, 500)); jobs = [j for j in jobs if not j[-1].exists()]; t = time.time(); done = 0; print(len(jobs), "rasters", flush=True)
    def one(j):
        svc, x, y, w, h, res, p = j; a = fetch.tile(svc, x, y, w, h, res).astype("f4"); q = p.with_suffix(".part.npy"); np.save(q, a); q.rename(p)
    with ThreadPoolExecutor(8) as ex:
        for f in as_completed([ex.submit(one, j) for j in jobs]):
            f.result(); done += 1
            if done % 20 == 0: print(f"{time.time() - t:6.0f}s {done}/{len(jobs)}", flush=True)

def satellite():
    """raw/region/s2.npy: red, green, blue, near infrared on 20 May 2025 over WIDE at 10 m. raw/region/s2_bare.npy: red, near infrared and cloud class of the early-spring scenes over BOX."""
    import rasterio, sentinel
    from rasterio.merge import merge
    bounds = lambda b: (ORIGIN[0] + b[0], ORIGIN[1] + b[1], ORIGIN[0] + b[2], ORIGIN[1] + b[3])
    if not (RAW / "s2.npy").exists():
        def band(b): return merge([rasterio.open("/vsicurl/" + sentinel.B.format(t=k, i=v, b=b)) for k, v in sentinel.IDS.items()], bounds=bounds(WIDE), res=10, nodata=0)[0][0]
        with ThreadPoolExecutor(4) as ex: a = np.stack(list(ex.map(band, ("B04", "B03", "B02", "B08"))), -1)
        np.save(RAW / "s2.npy", a); print("s2", a.shape, "empty %.3f" % (a[..., 0] == 0).mean(), flush=True)
    if not (RAW / "s2_bare.npy").exists():
        U = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/32/V/{t}/{y}/{m}/{i}/{b}.tif"; n = ((BOX[3] - BOX[1]) // 10, (BOX[2] - BOX[0]) // 10)
        def one(k):
            d, b = k; ds = [rasterio.open("/vsicurl/" + U.format(t=t, y=d[:4], m=int(d[4:6]), i=BARE[t, d], b=b)) for t in ("KN", "LN")]
            return merge(ds, bounds=bounds(BOX), res=10, nodata=0, resampling=rasterio.enums.Resampling.nearest)[0][0][:n[0], :n[1]]
        K = [(d, b) for d in SCENES for b in ("B04", "B08", "SCL")]
        with ThreadPoolExecutor(6) as ex: r = list(ex.map(one, K))
        a = np.array(r).reshape(len(SCENES), 3, *r[0].shape); np.save(RAW / "s2_bare.npy", a)
        for d, q in zip(SCENES, a): print(d, "cloud or shadow %.3f" % np.isin(q[2], (3, 8, 9, 10)).mean(), "empty %.3f" % (q[0] == 0).mean(), flush=True)

if __name__ == "__main__":
    import sys
    dict(heights=heights, satellite=satellite)[sys.argv[1]]() if len(sys.argv) > 1 else (heights(), satellite()); print("done")
