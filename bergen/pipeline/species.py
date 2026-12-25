"""Spruce or pine. Changes the page's finished tree files in place; run it last, after each rebuild of those files.
  python3 species.py flatoy DATA   DATA/flatoy/trees.bin.gz and DATA/flatoy/past/YEAR.bin.gz, once after each rebuild
  python3 species.py centre DATA   DATA/trees.bin.gz, the centre of Bergen, once after each rebuild
  python3 species.py region DATA   the 2 km squares, DATA/region/I_J.bin.gz; does no harm when repeated
DATA is the page's data folder.
- An evergreen is a spruce where NIBIO's forest map SR16 (16 m squares) has spruce as the main species, or where it is over 8 m tall in one of the greenest places of the early-spring satellite images; otherwise a pine. SR16's pines are not used to undo a spruce.
  At Flatøy and in the squares, woods.py and cells.py have already applied the height rule. In the centre it is applied here.
- On the farm Austegarden (parcel 1/12 in the land register) every evergreen is a spruce, planted as Christmas trees in the 1990s by local account: none before, and small ones in 1996.
- Spruce does not grow wild on this coast, and most was planted after the war, so in 1931 and 1947 the other spruces are drawn as pines. In the squares around Flatøy the page does that itself (trees in js/cellwork.js)."""
import gzip, io, json, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
OX, OY, BOX = 297300, 6701100, (-3700, 13960, -100, 17560); PX = 4; SPRUCE = (82, 176, 56)
get = lambda u: urllib.request.urlopen(u, timeout=60).read()
def sr16(b, px):
    """Where SR16 has spruce, over the box b in local metres, px metres to a pixel."""
    w, h = (b[2] - b[0]) // px, (b[3] - b[1]) // px
    im = np.array(Image.open(io.BytesIO(get(f"https://wms.nibio.no/cgi-bin/sr16?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=SRRTRESLAG&STYLES=&CRS=EPSG:25832&BBOX={b[0]+OX},{b[1]+OY},{b[2]+OX},{b[3]+OY}&WIDTH={w}&HEIGHT={h}&FORMAT=image/png"))).convert("RGB"))
    assert im.shape == (h, w, 3) and set(map(tuple, np.unique(im.reshape(-1, 3), axis=0).tolist())) <= {SPRUCE, (205, 170, 101), (255, 220, 130), (255, 255, 255)}, "not the map that was expected"
    return (im == SPRUCE).all(2)
def raster():
    """Over BOX at 4 m: where SR16 has spruce, and the farm."""
    w, h = (BOX[2] - BOX[0]) // PX, (BOX[3] - BOX[1]) // PX
    d = json.loads(get(f"https://api.kartverket.no/eiendom/v1/punkt/omrader?nord={OY+15848}&ost={OX-2016}&koordsys=25832&radius=1&utkoordsys=25832&maksTreff=1"))["features"][0]; assert d["properties"]["matrikkelnummertekst"] == "1/12"
    m = Image.new("1", (w, h)); ImageDraw.Draw(m).polygon([((x - OX - BOX[0]) / PX, (BOX[3] - y + OY) / PX) for x, y in d["geometry"]["coordinates"][0]], fill=1)     # the outer ring: plots sold off inside it count as farm
    return sr16(BOX, PX), np.array(m)
def unpack(p):
    b = gzip.decompress(p.read_bytes()); n = int(np.frombuffer(b[:4], "<u4")[0]); h = json.loads(b[4:4 + n])
    return {k: np.frombuffer(b, d, int(np.prod(s)), 4 + n + o).reshape(s).copy() for k, (d, s, o) in h["arrays"].items()}, h["meta"]
def pack(p, arrays, meta):     # as export.pack
    h, blob = {}, b""
    for k, a in arrays.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    j = json.dumps(dict(arrays=h, meta=meta)).encode(); j += b" " * (-(len(j) + 4) % 8); p.write_bytes(gzip.compress(np.uint32(len(j)).tobytes() + j + blob, 9, mtime=0))
join = lambda s: (s[0].astype("u2") | s[1].astype("u2") << 8).astype("i2").reshape(6, -1)
split = lambda t: np.frombuffer(np.ascontiguousarray(t.astype("<i2")).tobytes(), "u1").reshape(-1, 2).T.copy()
def main(D):
    spruce, farm = raster(); A, M = unpack(D / "trees.bin.gz"); assert not M.get("species"), "already done"; t = join(A["t"]); o = M["origin"]
    def at(g, t):
        x, y = t[0] / 10 + o[0], t[1] / 10 + o[1]; c, r = ((x - BOX[0]) // PX).astype(int), ((BOX[3] - y) // PX).astype(int); ok = (c >= 0) & (r >= 0) & (c < g.shape[1]) & (r < g.shape[0]); v = np.zeros(len(x), bool); v[ok] = g[r[ok], c[ok]]; return v
    old = t[5].copy(); on = at(farm, t); ever = np.isin(old, (1, 2)); t[5][(old == 2) & (on | at(spruce, t))] = 1; planted = on & ever; r = np.random.default_rng(90)
    print("today", {k: (int((old == k).sum()), int((t[5] == k).sum())) for k in range(4)}, "planted on the farm", int(planted.sum()), "of them pines before", int((planted & (old == 2)).sum()))
    A["t"] = split(t); M |= dict(kinds=[int((t[5] == k).sum()) for k in range(4)], species=True); pack(D / "trees.bin.gz", A, M)
    for y in (1931, 1947, 1984, 1996):
        p = D / "past" / f"{y}.bin.gz"; P, m = unpack(p); s = np.unpackbits(P["tree"])[:t.shape[1]] > 0; more = [join(P["sown"])] if "sown" in P else []; was = int(s.sum())
        for q in more: q[5][at(farm, q) & np.isin(q[5], (1, 2))] = 0      # sown woods of the time on the farm are leafy
        if y == 1996: q = t[:, s & planted].copy(); q[3] = r.integers(12, 23, q.shape[1]); q[4] = 80; more.append(q)
        s &= ~planted
        if y < 1950:
            for q in more: q[5][q[5] == 1] = 2
            k = s & (t[5] == 1); q = t[:, k].copy(); q[5] = 2; more.append(q); s &= ~k
        P["tree"] = np.packbits(s); sown = np.hstack(more) if more else np.zeros((6, 0), "i2")
        if sown.size: P["sown"] = split(sown)
        pack(p, P, m); print(y, "from today", was, "->", int(s.sum()), "own trees", sown.shape[1], "kinds", [int((sown[5] == k).sum()) for k in range(4)])
def greenness(b):
    """The vegetation index in early spring over the box b at 10 m, from the six satellite pictures of woods.py."""
    import rasterio; from rasterio.windows import from_bounds
    src = (Path(__file__).parent / "woods.py").read_text(); B, IDS = re.search(r'^B = "(.*)"', src, re.M)[1], json.loads(re.search(r"^IDS = (\[.*\])", src, re.M)[1])
    def one(a):
        i, k = a; d = i.split("_")[2]
        with rasterio.open("/vsicurl/" + B.format(y=d[:4], m=int(d[4:6]), i=i, b=k)) as f: return f.read(1, window=from_bounds(b[0] + OX, b[1] + OY, b[2] + OX, b[3] + OY, f.transform), out_shape=((b[3] - b[1]) // 10, (b[2] - b[0]) // 10))
    with ThreadPoolExecutor(6) as p: a = np.array(list(p.map(one, [(i, k) for i in IDS for k in ("B04", "B08", "SCL")]))).reshape(len(IDS), 3, (b[3] - b[1]) // 10, -1).astype("f4")
    ok = ~np.isin(a[:, 2], (0, 1, 3, 8, 9, 10)); print("clear pictures per pixel, least and median", ok.sum(0).min(), np.median(ok.sum(0))); return np.nan_to_num(np.nanmedian(np.where(ok, (a[:, 1] - a[:, 0]) / (a[:, 1] + a[:, 0] + 1), np.nan), 0))
def centre(D):
    from scipy import ndimage as ni
    b = (-1600, -1800, 1800, 1600); A, M = unpack(D / "trees.bin.gz"); assert not M.get("species"), "already done"; t = join(A["t"]); x, y = t[0] / 10, t[1] / 10; h = t[3] / 10; assert x.min() > b[0] and x.max() < b[2] and y.min() > b[1] and y.max() < b[3]
    nd = ni.map_coordinates(greenness(b), [(b[3] - y) / 10 - .5, (x - b[0]) / 10 - .5], order=1, mode="nearest") + np.random.default_rng(5).normal(0, .015, len(x)); tall = (nd > .785) & (h > 8); on = sr16(b, 4)[((b[3] - y) // 4).astype(int), ((x - b[0]) // 4).astype(int)]
    ever = t[5] == 1; t[5][ever & ~(tall | on)] = 2; print("leafy, spruce, pine", np.bincount(t[5]), "spruces by height rule", int((ever & tall).sum()), "by SR16", int((ever & on).sum()), "both", int((ever & on & tall).sum()))
    A["t"] = split(t); pack(D / "trees.bin.gz", A, M | dict(kinds=np.bincount(t[5]).tolist(), species=True))
def region(D):
    F = {tuple(map(int, f.name.split(".")[0].split("_"))): f for f in (D / "region").iterdir() if re.fullmatch(r"-?\d+_-?\d+\.bin\.gz", f.name)}; n = np.zeros((2, 3), int)
    def one(a):
        (i, j), f = a; A, M = unpack(f); t = A["t"]; k = t >> 6; q = np.array([((t > 0) & (k == v)).sum() for v in range(3)]); m = np.zeros(t.shape, bool)
        if q[2]: s = sr16((i * 2000, j * 2000, i * 2000 + 2000, j * 2000 + 2000), 8); r = ((np.arange(320) + .5) * 6.25 // 8).astype(int); m = (t > 0) & (k == 2) & s[np.ix_(r, r)]
        if m.any(): t[m] = t[m] & 63 | 64; pack(f, A, M)
        return q, int(m.sum())
    with ThreadPoolExecutor(6) as p: R = list(p.map(one, F.items()))
    q = sum(a for a, _ in R); c = sum(b for _, b in R); print(len(F), "squares", sum(b > 0 for _, b in R), "changed; leafy, spruce, pine", q.tolist(), "->", [int(q[0]), int(q[1] + c), int(q[2] - c)])
if __name__ == "__main__": D = Path(sys.argv[2]); dict(flatoy=lambda: main(D / "flatoy"), centre=lambda: centre(D), region=lambda: region(D))[sys.argv[1]]()
