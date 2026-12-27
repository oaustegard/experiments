"""A laser survey as rasters, one file for each of its tiles; the points are not kept. area.LIDAR names the source: "noaa" is Montgomery County in February 2018 (M-NCPPC, served by NOAA),
"3dep" is USGS 3DEP from Microsoft's Planetary Computer (Washtenaw County, flown in April 2017).

  python3 lidar.py [n]      raw/las/NAME.npz for every tile that touches a block, or for the first n; tiles nearest the saved rides first

Each file holds, in units of 1/64 m above NAVD88 with 0 for no data: `top`, the highest return in each half metre; `low`, the mean of the ground returns in each metre.
`last`, the highest of the last returns in each half metre: through a leafless tree this is the roof under it, where `top` is the crown.
And `veg`: the share, out of 255, of the returns in each metre that belong to pulses with several returns, high in trees and low on roofs."""
import io, json, sqlite3, sys, time, urllib.request
from multiprocessing import Pool
import laspy, numpy as np, shapely
from numba import njit
from shapely.geometry import box
from common import *
import region

IDX = "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/geoid18/9235/tileindex_2018_mont_pg_m9235.gpkg"
def ask(url, data=None): return json.load(urllib.request.urlopen(urllib.request.Request(url, json.dumps(data).encode() if data else None, {"User-Agent": UA, "Content-Type": "application/json"}), timeout=90))
def tiles():
    if area.LIDAR == "3dep": return tiles_3dep()
    p = RAW / "lidar2018.gpkg"; (RAW / "las").mkdir(exist_ok=True)
    if not p.exists(): urllib.request.urlretrieve(IDX, p)
    c = sqlite3.connect(p); out = []; want = [box(i * C - 20, j * C - 20, i * C + C + 20, j * C + C + 20) for i, j in region.candidates()]; T = shapely.STRtree(want)
    for name, url, g in c.execute("select filename, url, geom from tileindex_2018_mont_pg_m9235"):
        env = (g[3] >> 1) & 7; g = shapely.from_wkb(g[8 + (0, 32, 48, 48, 64)[env]:]); g = shapely.transform(g, lambda q: q - ORIGIN); k = T.query(g, predicate="intersects")
        if len(k): out.append((int(k.min()), name.split(".")[0], url, g.bounds))
    return sorted(out)
PC = "https://planetarycomputer.microsoft.com/api/"
def tiles_3dep():
    p = RAW / "lidar3dep.json"; (RAW / "las").mkdir(exist_ok=True); want = [box(i * C - 20, j * C - 20, i * C + C + 20, j * C + C + 20) for i, j in region.candidates()]; T = shapely.STRtree(want); out = []
    if not p.exists():
        x0, y0, x1, y1 = region.bounds(); lon, lat = region.unproj([x0, x0, x1, x1], [y0, y1, y0, y1]); q = dict(collections=["3dep-lidar-copc"], bbox=[float(v) for v in (min(lon), min(lat), max(lon), max(lat))], limit=250); url, F = PC + "stac/v1/search", []
        while url: d = ask(url, q); F += [(f["id"], f["assets"]["data"]["href"], f["properties"]["proj:bbox"]) for f in d["features"]]; n = next((l for l in d["links"] if l["rel"] == "next"), None); url, q = (n["href"], n.get("body")) if n else (None, None)
        p.write_text(json.dumps(F))
    for name, url, b in json.loads(p.read_text()):
        b = (b[0] - ORIGIN[0], b[1] - ORIGIN[1], b[3] - ORIGIN[0], b[4] - ORIGIN[1]); k = T.query(box(*b), predicate="intersects")
        if len(k): out.append((int(k.min()), name.replace("USGS_LPC_", ""), url, b))
    return sorted(out)
_key = {}
def sign(url):
    """The Planetary Computer gives out keys that last an hour, without an account."""
    if area.LIDAR != "3dep": return url
    if time.time() - _key.get("at", 0) > 1500: _key.update(at=time.time(), v=ask(PC + "sas/v1/token/usgslidareuwest/usgs-3dep-copc")["token"])
    return url + "?" + _key["v"]
DECKS = area.LIDAR == "noaa"       # class 17 marks the decks of bridges, which cells.py wants to see; the survey of Washtenaw County goes without
@njit(cache=True)
def add(x, y, z, cl, nr, rn, decks, ceil, top, last, lsum, ln, vn, vm):
    H, W = top.shape
    for k in range(len(x)):
        if cl[k] == 7 or cl[k] == 17 and not decks or cl[k] == 18 or z[k] < -30 or z[k] > 600: continue
        c = int(x[k] * 2); r = H - 1 - int(y[k] * 2)
        if x[k] < 0 or y[k] < 0 or r < 0 or c >= W: continue
        if z[k] > ceil[r // 100, c // 100]: continue
        if z[k] > top[r, c]: top[r, c] = z[k]
        if rn[k] == nr[k] and z[k] > last[r, c]: last[r, c] = z[k]
        r >>= 1; c >>= 1; vn[r, c] += 1
        if nr[k] > 1: vm[r, c] += 1
        if cl[k] == 2: lsum[r, c] += z[k]; ln[r, c] += 1
HIGH = getattr(area, "HIGH", 0)
def ceiling(Q, W, H):
    """Height above which a return is a cloud and not a building, for each square of 50 m: area.HIGH metres above the ground there. The highest return is what counts, so a cloud would hide everything below it."""
    h, w = (H + 49) // 50, (W + 49) // 50; s, n = np.zeros(h * w), np.zeros(h * w)
    for x, y, z, cl, *_ in Q if HIGH else []:
        k = (cl == 2) & (x >= 0) & (y >= 0) & (x < W) & (y < H); i = ((H - 1 - y[k].astype(int)) // 50) * w + x[k].astype(int) // 50; s += np.bincount(i, z[k], h * w); n += np.bincount(i, minlength=h * w)
    if not n.any(): return np.full((h, w), 600.)
    g = (s / np.maximum(n, 1)).reshape(h, w); from scipy import ndimage as ni; return g[tuple(ni.distance_transform_edt(n.reshape(h, w) == 0, return_distances=False, return_indices=True))] + HIGH
def one(t):
    _, name, url, b = t; p = RAW / "las" / f"{name}.npz"
    if p.exists() and "last" in np.load(p).files: return name, 0, 0, 0, 0        # older files lack the last returns
    t0 = time.time()
    for turn in range(5):
        try: d = urllib.request.urlopen(sign(url), timeout=120).read(); break
        except Exception as e:
            if turn == 4: return name, repr(e)[:200], 0, 0, 0
            time.sleep(3 * 2 ** turn)
    size = len(d); t1 = time.time(); x0, y0 = int(np.floor(b[0])) - 1, int(np.floor(b[1])) - 1; W, H = int(np.ceil(b[2])) + 1 - x0, int(np.ceil(b[3])) + 1 - y0
    top, last = np.full((2 * H, 2 * W), -99, "f4"), np.full((2 * H, 2 * W), -99, "f4"); ls, ln, vn, vm = np.zeros((H, W)), np.zeros((H, W), "i4"), np.zeros((H, W), "i4"), np.zeros((H, W), "i4"); n = 0
    with laspy.open(io.BytesIO(d), laz_backend=laspy.LazBackend.Lazrs) as f:
        Q = [(np.asarray(q.x) - ORIGIN[0] - x0, np.asarray(q.y) - ORIGIN[1] - y0, np.asarray(q.z), np.asarray(q.classification), np.asarray(q.number_of_returns), np.asarray(q.return_number)) for q in f.chunk_iterator(3_000_000)]
    del d; ceil = ceiling(Q, W, H)
    for q in Q: n += len(q[0]); add(*q, DECKS, ceil, top, last, ls, ln, vn, vm)
    u = lambda a, ok: np.where(ok, np.clip(np.round((a + 100) * 64), 1, 65535), 0).astype("u2")
    # differences along the rows pack to half the size
    pack = lambda a: np.diff(a, axis=1, prepend=np.zeros((len(a), 1), a.dtype))
    q = p.with_suffix(".part.npz"); np.savez_compressed(q, box=(x0, y0, x0 + W, y0 + H), top=pack(u(top, top > -90)), last=pack(u(last, last > -90)), low=pack(u(ls / np.maximum(ln, 1), ln > 0)), veg=(255 * vm / np.maximum(vn, 1)).astype("u1"), n=n); q.rename(p); return name, n, size, t1 - t0, time.time() - t0
def load(p, last=False):
    d = np.load(p); un = lambda a: (lambda v: np.where(v > 0, v / 64. - 100, np.nan).astype("f4"))(np.cumsum(a, axis=1, dtype="u2")); return tuple(int(v) for v in d["box"]), un(d["last" if last else "top"]), un(d["low"]), d["veg"]
if __name__ == "__main__":
    T = tiles(); print(len(T), "tiles", flush=True); T = T[:int(sys.argv[1])] if len(sys.argv) > 1 else T; t0 = time.time(); got = 0; bad = []
    with Pool(int(os.environ.get("JOBS", 6))) as p:
        for k, (name, n, b, dl, s) in enumerate(p.imap_unordered(one, T)):
            if isinstance(n, str): bad.append(name); print("FAILED", name, n, flush=True); continue
            got += b
            if len(T) < 12 or k % 20 == 0: print(f"{time.time() - t0:.0f}s {k + 1}/{len(T)} {name} {n / 1e6:.1f} M points {b / 1e6:.0f} MB, download {dl:.1f}s, all {s:.1f}s; {got / 1e9:.1f} GB", flush=True)
    print("done, failed:", bad)
