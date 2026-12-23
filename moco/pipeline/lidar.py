"""The laser survey of Montgomery County from February 2018 (M-NCPPC, served by NOAA) as rasters, one file for each of its tiles; the points are not kept.

  python3 lidar.py [n]      raw/las/NAME.npz for every tile that touches a block, or for the first n; tiles nearest the saved rides first

Each file holds, in units of 1/64 m above NAVD88 with 0 for no data: `top`, the highest return in each half metre; `low`, the mean of the ground returns in each metre.
And `veg`: the share, out of 255, of the returns in each metre that belong to pulses with several returns, high in trees and low on roofs."""
import io, sqlite3, sys, time, urllib.request
from multiprocessing import Pool
import laspy, numpy as np, shapely
from numba import njit
from shapely.geometry import box
from common import *
import region

IDX = "https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/geoid18/9235/tileindex_2018_mont_pg_m9235.gpkg"
def tiles():
    p = RAW / "lidar2018.gpkg"; (RAW / "las").mkdir(exist_ok=True)
    if not p.exists(): urllib.request.urlretrieve(IDX, p)
    c = sqlite3.connect(p); out = []; want = [box(i * C - 20, j * C - 20, i * C + C + 20, j * C + C + 20) for i, j in region.candidates()]; T = shapely.STRtree(want)
    for name, url, g in c.execute("select filename, url, geom from tileindex_2018_mont_pg_m9235"):
        env = (g[3] >> 1) & 7; g = shapely.from_wkb(g[8 + (0, 32, 48, 48, 64)[env]:]); g = shapely.transform(g, lambda q: q - ORIGIN); k = T.query(g, predicate="intersects")
        if len(k): out.append((int(k.min()), name.split(".")[0], url, g.bounds))
    return sorted(out)
@njit(cache=True)
def add(x, y, z, cl, nr, top, lsum, ln, vn, vm):
    H, W = top.shape
    for k in range(len(x)):
        if cl[k] == 7 or cl[k] == 18 or z[k] < -30 or z[k] > 600: continue
        c = int(x[k] * 2); r = H - 1 - int(y[k] * 2)
        if x[k] < 0 or y[k] < 0 or r < 0 or c >= W: continue
        if z[k] > top[r, c]: top[r, c] = z[k]
        r >>= 1; c >>= 1; vn[r, c] += 1
        if nr[k] > 1: vm[r, c] += 1
        if cl[k] == 2: lsum[r, c] += z[k]; ln[r, c] += 1
def one(t):
    _, name, url, b = t; p = RAW / "las" / f"{name}.npz"
    if p.exists(): return name, 0, 0, 0, 0
    t0 = time.time()
    for turn in range(5):
        try: d = urllib.request.urlopen(url, timeout=120).read(); break
        except Exception as e:
            if turn == 4: return name, repr(e)[:200], 0, 0, 0
            time.sleep(3 * 2 ** turn)
    t1 = time.time(); x0, y0 = int(np.floor(b[0])) - 1, int(np.floor(b[1])) - 1; W, H = int(np.ceil(b[2])) + 1 - x0, int(np.ceil(b[3])) + 1 - y0
    top = np.full((2 * H, 2 * W), -99, "f4"); ls, ln, vn, vm = np.zeros((H, W)), np.zeros((H, W), "i4"), np.zeros((H, W), "i4"), np.zeros((H, W), "i4"); n = 0
    with laspy.open(io.BytesIO(d), laz_backend=laspy.LazBackend.Lazrs) as f:
        for q in f.chunk_iterator(3_000_000): add(np.asarray(q.x) - ORIGIN[0] - x0, np.asarray(q.y) - ORIGIN[1] - y0, np.asarray(q.z), np.asarray(q.classification), np.asarray(q.number_of_returns), top, ls, ln, vn, vm); n += len(q)
    u = lambda a, ok: np.where(ok, np.clip(np.round((a + 100) * 64), 1, 65535), 0).astype("u2")
    # differences along the rows pack to half the size
    pack = lambda a: np.diff(a, axis=1, prepend=np.zeros((len(a), 1), a.dtype))
    q = p.with_suffix(".part.npz"); np.savez_compressed(q, box=(x0, y0, x0 + W, y0 + H), top=pack(u(top, top > -90)), low=pack(u(ls / np.maximum(ln, 1), ln > 0)), veg=(255 * vm / np.maximum(vn, 1)).astype("u1"), n=n); q.rename(p); return name, n, len(d), t1 - t0, time.time() - t0
def load(p):
    d = np.load(p); un = lambda a: (lambda v: np.where(v > 0, v / 64. - 100, np.nan).astype("f4"))(np.cumsum(a, axis=1, dtype="u2")); return tuple(int(v) for v in d["box"]), un(d["top"]), un(d["low"]), d["veg"]
if __name__ == "__main__":
    T = tiles(); print(len(T), "tiles", flush=True); T = T[:int(sys.argv[1])] if len(sys.argv) > 1 else T; t0 = time.time(); got = 0; bad = []
    with Pool(int(os.environ.get("JOBS", 6))) as p:
        for k, (name, n, b, dl, s) in enumerate(p.imap_unordered(one, T)):
            if isinstance(n, str): bad.append(name); print("FAILED", name, n, flush=True); continue
            got += b
            if len(T) < 12 or k % 20 == 0: print(f"{time.time() - t0:.0f}s {k + 1}/{len(T)} {name} {n / 1e6:.1f} M points {b / 1e6:.0f} MB, download {dl:.1f}s, all {s:.1f}s; {got / 1e9:.1f} GB", flush=True)
    print("done, failed:", bad)
