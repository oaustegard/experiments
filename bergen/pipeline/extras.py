"""What the page needs of the region beyond the cells near the camera. Needs AREA=region, and cells.py build and paint first.

  python3 extras.py wide      data/region/wide.bin.gz, coarse hills with their woods; data/region/sat.webp, the satellite picture at 25 m
  python3 extras.py homes     data/region/homes.bin.gz, every house as a box with a roof, for looking at from afar
  python3 extras.py roads     data/region/roads.bin.gz, main roads for moving traffic
  python3 extras.py index     data/region/index.json, the list of cells and the place names
  python3 extras.py report    results/build_region.json, the counts quoted in RESULTS.md"""
import json, pickle, sys, time
from multiprocessing import Pool
import cv2, numpy as np, shapely
from pydelatin import Delatin
from scipy import ndimage as ni
from shapely.geometry import LineString, Point, box
import cells, export, grid, region
from cells import C, WORK, OUT, RAW
from region import WIDE, HEROES, HERO

NX, NY = (WIDE[2] - WIDE[0]) // C, (WIDE[3] - WIDE[1]) // C
def warp(h): return np.log1p(np.maximum(h, 0) * .03) / .06 + np.minimum(h, 0)       # an error of 1 here is 2 m at the shore and 8 m on a hill of 100 m
def mosaic():
    """Heights at 10 m over WIDE, treetops included where there are cells; -8 in the sea."""
    a = np.full(((WIDE[3] - WIDE[1]) // 10, (WIDE[2] - WIDE[0]) // 10), np.nan, "f4")
    for p in RAW.glob("wide20_*.npy"):
        x, y = map(int, p.stem.split("_")[1:]); q = np.load(p); q = np.where(np.isfinite(q) & (q > .4), q, -8).astype("f4"); q = np.repeat(np.repeat(q, 2, 0), 2, 1); r1 = (WIDE[3] - y) // 10; c0 = (x - WIDE[0]) // 10; h, w = q.shape; r0 = r1 - h
        q = q[max(0, -r0):, :a.shape[1] - c0]; a[max(r0, 0):r1, c0:c0 + q.shape[1]] = q
    a = np.where(np.isfinite(a), a, -8); known = np.zeros((NY, NX), bool)
    for p in cells.files():
        i, j = map(int, p.stem.split("_")); h, can = pickle.load(open(p, "rb"))["top"]; r0 = (WIDE[3] - j * C - C) // 10; c0 = (i * C - WIDE[0]) // 10; can = cv2.GaussianBlur(can, (0, 0), 1.2); a[r0:r0 + 200, c0:c0 + 200] = np.where(h < .2, -8, np.maximum(h, 1.2) + can); known[j - WIDE[1] // C, i - WIDE[0] // C] = True
    for i, j in region.candidates():        # cells of open sea have no file
        if not known[j - WIDE[1] // C, i - WIDE[0] // C]: r0 = (WIDE[3] - j * C - C) // 10; c0 = (i * C - WIDE[0]) // 10; a[r0:r0 + 200, c0:c0 + 200] = -8
    return a, known
def block(k):
    i, j = k; r1 = (NY - j) * 200; c0 = i * 200; q = M[r1 - 200:r1 + 1, c0:c0 + 201]
    if (q < 0).all(): return None
    fine = KNOWN[j, i]; t = Delatin(np.ascontiguousarray(warp(q)), max_error=1.15 if fine else 2.4); v = np.array(t.vertices).reshape(-1, 3)[:, :2].round().astype(int)      # row 0 is the south edge
    v = np.unique(np.vstack([v, [[0, 0], [200, 0], [0, 200], [200, 200]]]), axis=0); m = sum(((v[:, 0] >> 3 >> b & 1) << 2 * b | (v[:, 1] >> 3 >> b & 1) << 2 * b + 1) for b in range(6)); v = v[np.argsort(m, kind="stable")]
    return i, j, v, q[::1][200 - v[:, 1], v[:, 0]]
def wide():
    global M, KNOWN
    a, KNOWN = mosaic(); M = np.pad(a, ((0, 1), (0, 1)), mode="edge")
    with Pool(4) as p: B = [b for b in p.map(block, [(i, j) for j in range(NY) for i in range(NX)], chunksize=20) if b]
    z = np.concatenate([np.diff(np.round(b[3] * 4).astype("i4"), prepend=0) for b in B]).astype("<i2"); xy = np.vstack([np.diff(b[2], axis=0, prepend=[[0, 0]]) for b in B]).astype("i2")
    export.OUT = OUT; export.pack("wide", dict(xy=(xy % 256).astype("u1").T.copy(), z=export.split(z), n=np.array([len(b[2]) for b in B]).astype("<u2"), i=np.array([b[0] for b in B]).astype("u1"), j=np.array([b[1] for b in B]).astype("u1")), dict(box=WIDE, size=C)); print(len(B), "blocks", len(z), "vertices; in cells", sum(len(b[2]) for b in B if KNOWN[b[1], b[0]]))
    s = np.load(RAW / "s2.npy", mmap_mode="r")[..., :3].astype("f4") / 1e4; e = (np.sqrt(np.clip(cv2.resize(s, (2720, 3200), interpolation=cv2.INTER_AREA) * 4, 0, 1)) * 255).astype("u1")[..., ::-1]; cv2.imwrite(str(OUT / "sat.webp"), e, [cv2.IMWRITE_WEBP_QUALITY, 82]); print("sat.webp", (OUT / "sat.webp").stat().st_size // 1000, "kB")

def homes():
    P = pickle.load(open(WORK / "paint.pkl", "rb")); K, A = [], []; F = pickle.load(open(WORK / "features.pkl", "rb"))
    def rect(g):
        q = np.array(g.minimum_rotated_rectangle.exterior.coords)[:4]; e = q[1] - q[0], q[2] - q[1]; l = [np.hypot(*v) for v in e]; k = int(l[1] > l[0]); f = min(1, np.sqrt(g.area / max(l[0] * l[1], 1))); return *q.mean(0), l[k] * f, l[1 - k] * f, np.arctan2(e[k][1], e[k][0]) % np.pi
    for p in cells.files():
        i, j = map(int, p.stem.split("_")); R = []
        for b, (st, w, r) in zip(pickle.load(open(p, "rb"))["bld"], P.get(p.stem, [])):
            if b["poly"].area < 34: continue
            x, y, l, d, a = rect(b["poly"]); R.append((x - i * C, y - j * C, b["zb"], l, d, a, cells.low(b) or max(b["eave"] - b["zb"], 2.2), max(b["zt"] - b["eave"], 0) if b["slope"] > .2 and not cells.low(b) else 0, *w, *r))
        if R: K.append((i, j, len(R))); A.append(np.array(R))
    # Flatøy's own square is drawn from its own files; from afar its houses are plain boxes too
    f = box(*HERO["flatoy"][0]); by = {}
    for k, t, g in F["bld"]:
        if g.area > 34 and f.contains(g): c = g.centroid; by.setdefault((int(c.x // C), int(c.y // C)), []).append(g)
    for (i, j), G in by.items():
        w = (i * C, j * C, i * C + C, j * C + C); D, S = grid.Grid(np.nan_to_num(cells.raw("dtm", w)), w, 1), grid.Grid(np.nan_to_num(cells.raw("dom", w)), w, 1); R = []; rng = np.random.default_rng((i + 50) * 99 + j)
        for g in G:
            x, y, l, d, a = rect(g); z = float(D.at(x, y)[0]); h = float(np.clip(S.at(x, y)[0] - z, 3, 25)); c = [(228, 226, 220), (150, 60, 50), (205, 190, 150), (120, 130, 135)][rng.integers(4)]; R.append((x - w[0], y - w[1], z, l, d, a, h * .7, h * .3, *c, 95, 90, 88))
        n = [k for k, q in enumerate(K) if q[:2] == (i, j)]
        if n: A[n[0]] = np.vstack([A[n[0]], R]); K[n[0]] = (i, j, len(A[n[0]]))
        else: K.append((i, j, len(R))); A.append(np.array(R))
    # sorted along rows of 100 m, so that neighbours follow each other
    A = [a[np.lexsort((a[:, 0], a[:, 1] // 100))] for a in A]; a = np.vstack(A); u = lambda v, s, hi=255: np.clip(np.round(v * s), 0, hi)
    xyz = np.vstack([np.diff(np.round(q[:, :3] * [2, 2, 4]), axis=0, prepend=[[0, 0, 0]]) for q in A]).astype("<i2")
    export.OUT = OUT; export.pack("homes", dict(p=export.split(xyz.T.copy()), s=np.stack([u(a[:, 3], 2), u(a[:, 4], 2), u(a[:, 5], 255 / np.pi), u(a[:, 6], 4), u(a[:, 7], 8)]).astype("u1"), c=(np.round(a[:, 8:14] / 8) * 8).clip(0, 255).astype("u1").T.copy(), k=np.array(K).astype("<i2")), {}); print(len(a), "houses in", len(K), "cells")

MAIN = dict(motorway=1, trunk=1, primary=1, secondary=0, tertiary=0)
def roads():
    F = pickle.load(open(WORK / "features.pkl", "rb")); W = []; hero = shapely.prepared.prep(shapely.union_all([HEROES]))
    for t, c in F["road"]:
        h = t["highway"]
        if h not in MAIN or t.get("tunnel"): continue
        g = LineString(c); n = max(1, int(np.ceil(g.length / 15))); p = np.array([g.interpolate(k / n, normalized=True).coords[0] for k in range(n + 1)]); one = t.get("oneway") == "yes" or h == "motorway" or t.get("junction") == "roundabout"
        if t.get("oneway") == "-1": p = p[::-1]; one = True
        if t.get("junction") != "roundabout": W.append(dict(p=p, one=one, fast=MAIN[h], bridge=bool(t.get("bridge")), wid=cells.width(t)))
    # heights: ground, or the lower surface of the deck on a bridge
    A = np.vstack([w["p"] for w in W]); at = np.cumsum([0] + [len(w["p"]) for w in W]); br = np.concatenate([np.full(len(w["p"]), w["bridge"]) for w in W]); Z = np.full(len(A), np.nan); key = np.floor(A / C).astype(int)
    for i, j in np.unique(key, axis=0):
        k = np.nonzero((key == [i, j]).all(1))[0]
        if not (RAW / f"dtm_{i}_{j}.npy").exists(): continue
        w = (i * C, j * C, i * C + C, j * C + C); W1 = (w[0] - 8, w[1] - 8, w[2] + 8, w[3] + 8); D = grid.Grid(cells.fill(cells.raw("dtm", W1)), W1, 1); Z[k] = D.at(*A[k].T); b = k[br[k]]
        if len(b): S = grid.Grid(cells.fill(cells.raw("dom", W1)), W1, 1); Z[b] = np.maximum(Z[b], np.percentile([S.at(A[b, 0] + u, A[b, 1] + v) for u, v in ((0, 0), (1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5))], 25, axis=0))
    for w, a, b in zip(W, at[:-1], at[1:]): w["p"] = np.column_stack([w["p"], Z[a:b]])
    # join ways end to end, straight on where there is a choice
    r = lambda p: (round(float(p[0]), 1), round(float(p[1]), 1)); ends = {}
    for k, w in enumerate(W):
        ends.setdefault(r(w["p"][0]), []).append((k, 0))
        if not w["one"]: ends.setdefault(r(w["p"][-1]), []).append((k, 1))
    used = np.zeros(len(W), bool); out = []
    def follow(p, one):
        """The next piece after the last point of p, read in its direction of travel."""
        d = p[-1, :2] - p[-2, :2]; best = None
        for k, e in ends.get(r(p[-1]), []):
            if used[k] or W[k]["one"] != one: continue
            q = W[k]["p"][::-1] if e else W[k]["p"]; f = q[1, :2] - q[0, :2]; c = float(d @ f / max(np.hypot(*d) * np.hypot(*f), 1e-6))
            if c > .5 and (best is None or c > best[0]): best = c, k, q
        return best
    for k in np.argsort([-w["fast"] for w in W], kind="stable"):
        if used[k]: continue
        used[k] = True; p = W[k]["p"]; one = W[k]["one"]
        for turn in range(1 if one else 2):
            while (b := follow(p, one)): used[b[1]] = True; p = np.vstack([p, b[2][1:]])
            if not one: p = p[::-1]
        ok = np.isfinite(p[:, 2]) & ~shapely.contains_xy(HEROES, p[:, 0], p[:, 1])
        for s in np.split(np.arange(len(p)), np.nonzero(np.diff(ok.astype(int)))[0] + 1):
            if not ok[s[0]] or len(s) < 9: continue
            q = p[s].copy()
            for _ in range(2): q[1:-1, 2] = (q[:-2, 2] + 2 * q[1:-1, 2] + q[2:, 2]) / 4
            out.append((q, one, W[k]["fast"], W[k]["wid"]))
    # points that the straight line between their neighbours already gives are left out
    thin = []
    for q, *m in out:
        g = [0]; 
        for i in range(1, len(q) - 1):
            a, b = q[g[-1]], q[i + 1]; s = np.linalg.norm(b - a); mid = q[g[-1] + 1:i + 1]; t = np.linalg.norm(mid[:, :2] - a[:2], axis=1)[:, None] / max(np.linalg.norm(b[:2] - a[:2]), 1e-6); e = np.abs(mid - (a + (b - a) * t)).max()
            if e > .25 or s > 120: g.append(i)
        thin.append(q[g + [len(q) - 1]])
    I = [np.round(q * [4, 4, 8]).astype("i4") for q in thin]; d = np.vstack([np.diff(q, axis=0, prepend=[[0, 0, 0]]) for q in I]).astype("<i4"); export.OUT = OUT
    export.pack("roads", dict(p=export.split(d.T.copy()), n=np.array([len(q) for q in I]).astype("<u2"), k=np.array([(o[1] << 1) | o[2] for o in out]).astype("u1"), w=np.array([round(o[3] * 10) for o in out]).clip(0, 255).astype("u1")), {}); print(len(out), "routes", "%.0f km" % (sum(np.hypot(*np.diff(o[0][:, :2], axis=0).T).sum() for o in out) / 1e3), len(d), "points")

RANK = dict(city=0, town=1, suburb=2, quarter=2, village=2, neighbourhood=3, hamlet=4)
def index():
    N = json.load(open(RAW / "osm_node.json"))["elements"]; from osm import proj
    have = sorted(p.name.split(".")[0] for p in OUT.glob("*_*.bin.gz")); U = shapely.union_all([box(i * C, j * C, i * C + C, j * C + C) for i, j in (map(int, h.split("_")) for h in have)]).buffer(600); names = []
    for e in N:
        t = e.get("tags", {}); k = RANK.get(t.get("place"))
        if k is None or not t.get("name"): continue
        x, y = map(float, proj(e["lon"], e["lat"]))
        if U.contains(Point(x, y)): names.append([t["name"], round(x), round(y), k])
    kb = {h: round((OUT / f"{h}.bin.gz").stat().st_size / 1e3) for h in have}; (OUT / "index.json").write_text(json.dumps(dict(cells=kb, places=names), ensure_ascii=False, separators=(",", ":"))); print(len(have), "cells", len(names), "names", (OUT / "index.json").stat().st_size, "bytes; total MB", round(sum(kb.values()) / 1e3, 1))
def report():
    """The counts quoted in RESULTS.md, read from the files the page loads and from the built cells."""
    import gzip
    from common import ROOT, WEB
    def head(p): b = gzip.decompress(p.read_bytes()); return json.loads(b[4:4 + int.from_bytes(b[:4], "little")])["arrays"]
    mb = lambda ps: round(sum(p.stat().st_size for p in ps) / 1e6, 1); kb = sorted(json.load(open(OUT / "index.json"))["cells"].values()); n = dict(buildings=0, churches=0, churches_from_25_cm=0, trees=0, bridges=0); land = 0; cells.ready()
    for p in cells.files():
        R = pickle.load(open(p, "rb")); i, j = R["cell"]; b = box(i * C, j * C, i * C + C, j * C + C); c = [q for q in R["bld"] if cells.sacred(q["tags"])]; land += shapely.union_all(cells.hits("land", b)).intersection(b).area / 1e6
        n["buildings"] += len(R["bld"]); n["churches"] += len(c); n["churches_from_25_cm"] += sum(bool(q["fine"]) for q in c); n["trees"] += int((R["trees"] > 0).sum()); n["bridges"] += len(R["bridges"])
    two = {k: head(WEB / "data" / d / "buildings.bin.gz")["zb"][1][0] for k, d in (("bergen", ""), ("flatoy", "flatoy"))}; r = head(OUT / "roads.bin.gz")["n"][1][0]
    out = dict(cells=len(kb), land_km2=round(land), **n, buildings_in_the_centre=two["bergen"], buildings_at_flatoy=two["flatoy"], buildings_in_all=n["buildings"] + sum(two.values()), data_mb=mb(OUT.glob("*")), cell_kb=dict(median=kb[len(kb) // 2], largest=kb[-1]), traffic_routes=r, place_names=len(json.load(open(OUT / "index.json"))["places"]), centre_data_mb=mb(q for q in (WEB / "data").glob("*") if q.is_file()), flatoy_data_mb=mb((WEB / "data" / "flatoy").glob("*")))
    (ROOT / "results" / "build_region.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n"); print(json.dumps(out, ensure_ascii=False))
if __name__ == "__main__":
    for c in sys.argv[1:]: t = time.time(); dict(wide=wide, homes=homes, roads=roads, index=index, report=report)[c](); print(c, f"{time.time() - t:.0f}s", flush=True)
