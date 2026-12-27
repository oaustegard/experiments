"""What the page needs beyond the blocks near the camera. Needs cells.py build and paint first; run again after new blocks are built.

  python3 extras.py wide      data/wide.bin.gz, the land around as small meshes; data/sat.webp, the satellite picture at 25 m, with water in its fourth channel
  python3 extras.py homes     data/homes.bin.gz, every house as a box with a roof, for looking at from afar
  python3 extras.py roads     data/roads.bin.gz, through roads for moving traffic
  python3 extras.py streets   data/streets.bin.gz, middle lines and names of the streets, for the maps and turn signs of a ride
  python3 extras.py index     data/index.json, the list of blocks and the place names
  python3 extras.py report    results/build.json, the counts quoted in RESULTS.md"""
import hashlib, gzip, json, pickle, sys, time
from multiprocessing import Pool
import cv2, numpy as np, shapely
from pydelatin import Delatin
from scipy import ndimage as ni
from shapely.geometry import LineString, Point, box
import cells, grid, region
from common import *
from mapdata import width
from paint import split
from region import WIDE

NX, NY = (WIDE[2] - WIDE[0]) // C, (WIDE[3] - WIDE[1]) // C; N = C // 10
def pack(name, A, meta):
    """gzip of a JSON header and the arrays, each starting at a multiple of 8 bytes."""
    h, blob = {}, b""
    for k, a in A.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    q = json.dumps(dict(arrays=h, meta=meta), separators=(",", ":")).encode(); q += b" " * (-(len(q) + 4) % 8); z = gzip.compress(np.uint32(len(q)).tobytes() + q + blob, 9, mtime=0); OUT.mkdir(parents=True, exist_ok=True); (OUT / f"{name}.bin.gz").write_bytes(z); print(name, len(z) // 1000, "kB")
def files(): return sorted((WORK / "cells").glob("*.pkl"))
def ndvi(s): return (s[..., 3] - s[..., 0]) / np.maximum(s[..., 3] + s[..., 0], 1e-3)
def mosaic():
    """Heights at 10 m over WIDE, treetops included."""
    a = np.load(RAW / "wide.npy").astype("f4"); a = np.where(np.isfinite(a), a, 0); s = np.load(RAW / "s2.npy", mmap_mode="r"); known = np.zeros((NY, NX), bool)
    # beyond the blocks the woods stand where the summer picture is dark and green
    red, nir = s[..., 0].astype("f4"), s[..., 3].astype("f4"); wood = ((nir - red) / np.maximum(nir + red, 1) > .78) & (red < 330) & (s[..., 1] < 620); a += 15 * cv2.GaussianBlur(ni.uniform_filter(wood.astype("f4"), 5).__gt__(.6).astype("f4"), (0, 0), 1.2)
    for p in files():
        i, j = map(int, p.stem.split("_")); h, can = pickle.load(open(p, "rb"))["top"]; r0 = (WIDE[3] - j * C - C) // 10; c0 = (i * C - WIDE[0]) // 10; a[r0:r0 + N, c0:c0 + N] = h + cv2.GaussianBlur(can, (0, 0), 1.2); known[j - WIDE[1] // C, i - WIDE[0] // C] = True
    return a, known
def block(k):
    i, j = k; r1 = (NY - j) * N; c0 = i * N; q = M[r1 - N:r1 + 1, c0:c0 + N + 1]
    t = Delatin(np.ascontiguousarray(q), max_error=4 if KNOWN[j, i] else 7); v = np.array(t.vertices).reshape(-1, 3)[:, :2].round().astype(int)      # row 0 is the south edge
    v = np.unique(np.vstack([v, [[0, 0], [N, 0], [0, N], [N, N]]]), axis=0); m = sum(((v[:, 0] >> 2 >> b & 1) << 2 * b | (v[:, 1] >> 2 >> b & 1) << 2 * b + 1) for b in range(6)); v = v[np.argsort(m, kind="stable")]
    return i, j, v, q[N - v[:, 1], v[:, 0]]
def wide():
    global M, KNOWN
    a, KNOWN = mosaic(); M = np.pad(a, ((0, 1), (0, 1)), mode="edge")
    with Pool(4) as p: B = p.map(block, [(i, j) for j in range(NY) for i in range(NX)], chunksize=20)
    z = np.concatenate([np.diff(np.round(b[3] * 4).astype("i4"), prepend=0) for b in B]).astype("<i2"); xy = np.vstack([np.diff(b[2], axis=0, prepend=[[0, 0]]) for b in B]).astype("i2")
    pack("wide", dict(xy=(xy % 256).astype("u1").T.copy(), z=split(z), n=np.array([len(b[2]) for b in B]).astype("<u2"), i=np.array([b[0] for b in B]).astype("u1"), j=np.array([b[1] for b in B]).astype("u1")), dict(box=WIDE, size=C)); print(len(B), "blocks", len(z), "vertices; in built blocks", sum(len(b[2]) for b in B if KNOWN[b[1], b[0]]))
    s = np.load(RAW / "s2.npy", mmap_mode="r")[..., :4].astype("f4") / 1e4; wet = (((s[..., 1] - s[..., 3]) / np.maximum(s[..., 1] + s[..., 3], .01) > .05) & (s[..., 3] < .11)).astype("f4"); wet *= ni.uniform_filter(wet, 5) > .5; n = ((WIDE[2] - WIDE[0]) // 25, (WIDE[3] - WIDE[1]) // 25); q = cv2.resize(s[..., :3], n, interpolation=cv2.INTER_AREA); w = cv2.resize(wet, n, interpolation=cv2.INTER_AREA)
    e = np.dstack([(np.sqrt(np.clip(q * 4, 0, 1)) * 255)[..., ::-1], 255 - w * 127]).astype("u1"); cv2.imwrite(str(OUT / "sat.webp"), e, [cv2.IMWRITE_WEBP_QUALITY, 80]); print("sat.webp", n, (OUT / "sat.webp").stat().st_size // 1000, "kB; water", f"{100 * w.mean():.1f}%")
def far(p):
    i, j = map(int, p.stem.split("_")); R = []
    def rect(g):
        q = np.array(g.minimum_rotated_rectangle.exterior.coords)[:4]; e = q[1] - q[0], q[2] - q[1]; l = [np.hypot(*v) for v in e]; k = int(l[1] > l[0]); f = min(1, np.sqrt(g.area / max(l[0] * l[1], 1))); return *q.mean(0), l[k] * f, l[1 - k] * f, np.arctan2(e[k][1], e[k][0]) % np.pi
    import homes as known       # the records and the photo, where a block has them
    for b, (st, w, r) in zip(*known.apply(p.stem, pickle.load(open(p, "rb"))["bld"], PAINT.get(p.stem, []))[:2]):
        if b["poly"].area < 34 or cells.modelled(b["poly"]) or cells.open_model(b): continue
        x, y, l, d, a = rect(b["poly"]); low = cells.low(b); R.append((x - i * C, y - j * C, b["zb"], l, d, a, low or max(b["eave"] - b["zb"], 2.2), max(b["zt"] - b["eave"], 0) if b["slope"] > .2 and not low else 0, *w, *r))
    return i, j, np.array(R)
def homes():
    global PAINT
    PAINT = pickle.load(open(WORK / "paint.pkl", "rb"))
    with Pool(4) as p: L = [q for q in p.imap(far, files(), chunksize=8) if len(q[2])]
    # sorted along rows of 100 m, so that neighbours follow each other. Heights take 2 bytes for the wall: the towers downtown are above 64 m
    A = [a[np.lexsort((a[:, 0], a[:, 1] // 100))] for _, _, a in L]; a = np.vstack(A); u = lambda v, s, hi=255: np.clip(np.round(v * s), 0, hi); xyz = np.vstack([np.diff(np.round(q[:, :3] * [2, 2, 4]), axis=0, prepend=[[0, 0, 0]]) for q in A]).astype("<i2")
    pack("homes", dict(p=split(xyz.T.copy()), s=np.stack([u(a[:, 3], 2), u(a[:, 4], 2), u(a[:, 5], 255 / np.pi), u(a[:, 6], 2), u(a[:, 7], 8)]).astype("u1"), c=(np.round(a[:, 8:14] / 8) * 8).clip(0, 255).astype("u1").T.copy(), k=np.array([(i, j, len(q)) for i, j, q in L]).astype("<i2")), {}); print(len(a), "houses in", len(L), "blocks")

MAIN = dict(motorway=1, trunk=1, primary=1, secondary=0, tertiary=0)
def roads():
    W = []; ok = {tuple(map(int, p.stem.split("_"))) for p in files()}
    for t, c in pickle.load(open(WORK / "roads.pkl", "rb")):
        h = t["highway"]
        if h not in MAIN: continue
        g = LineString(c); n = max(1, int(np.ceil(g.length / 5))); p = np.array([g.interpolate(k / n, normalized=True).coords[0] for k in range(n + 1)]); one = t.get("oneway") in ("yes", "1", "-1") or h == "motorway"
        if t.get("oneway") == "-1": p = p[::-1]
        W.append(dict(p=p, one=one, fast=MAIN[h], bridge=bool(t.get("bridge")), wid=width(t)))
    # heights: the levelled road, or the deck on a bridge
    A = np.vstack([w["p"] for w in W]); at = np.cumsum([0] + [len(w["p"]) for w in W]); br = np.concatenate([np.full(len(w["p"]), w["bridge"]) for w in W]); road = cells.Roads(); Z, D = road.level(A), road.deck(A); Z = np.where(br & np.isfinite(D) | ~np.isfinite(Z), D, Z); key = np.floor(A / C).astype(int); inside = np.array([(i, j) in ok for i, j in key])
    print(int((~np.isfinite(Z) & inside).sum()), "of", int(inside.sum()), "points beside the levelled roads")
    for w, a, b in zip(W, at[:-1], at[1:]): w["p"] = np.column_stack([w["p"], np.where(inside[a:b], Z[a:b], np.nan)])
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
        good = np.isfinite(p[:, 2])
        for s in np.split(np.arange(len(p)), np.nonzero(np.diff(good.astype(int)))[0] + 1):
            if good[s[0]] and len(s) >= 25: out.append((p[s].copy(), one, W[k]["fast"], W[k]["wid"]))
    # points that the straight line between their neighbours already gives are left out
    thin = []
    for q, *m in out:
        g = [0]
        for i in range(1, len(q) - 1):
            a, b = q[g[-1]], q[i + 1]; s = np.linalg.norm(b - a); mid = q[g[-1] + 1:i + 1]; t = np.linalg.norm(mid[:, :2] - a[:2], axis=1)[:, None] / max(np.linalg.norm(b[:2] - a[:2]), 1e-6); e = (np.abs(mid - (a + (b - a) * t)) / [.25, .25, .05]).max()
            if e > 1 or s > 120: g.append(i)
        thin.append(q[g + [len(q) - 1]])
    I = [np.round(q * [4, 4, 32]).astype("i4") for q in thin]; d = np.vstack([np.diff(q, axis=0, prepend=[[0, 0, 0]]) for q in I]).astype("<i4")
    pack("roads", dict(p=split(d.T.copy()), n=np.array([len(q) for q in I]).astype("<u2"), k=np.array([(o[1] << 1) | o[2] for o in out]).astype("u1"), w=np.array([round(o[3] * 10) for o in out]).clip(0, 255).astype("u1")), {}); print(len(out), "routes", "%.0f km" % (sum(np.hypot(*np.diff(o[0][:, :2], axis=0).T).sum() for o in out) / 1e3), len(d), "points")
# Classes in streets.bin.gz, by how wide the maps of a ride draw them; 0 is a path
STREET = dict(motorway=5, trunk=4, primary=4, motorway_link=3, trunk_link=3, primary_link=3, secondary=3, secondary_link=3, tertiary=2, tertiary_link=2, unclassified=1, residential=1, living_street=1, cycleway=0)
def streets():
    """Middle lines and names of the streets and the named paths, for the maps and the turn signs of a ride: metres, thinned to 1.5 m. A one-way street has 8 added to its class and runs in the direction of its traffic."""
    G = {}; names = {"": 0}; L = []
    for t, c in pickle.load(open(WORK / "roads.pkl", "rb")):
        h, n = t["highway"], t.get("name") or t.get("ref") or ""
        if t.get("footway") == "sidewalk" or h not in STREET and not n or h in ("steps", "service") and not n: continue
        c = np.asarray(c)[:, :2]; one = STREET.get(h, 0) and (t.get("oneway") in ("yes", "1", "-1") or h == "motorway"); G.setdefault((n, STREET.get(h, 0) | (8 if one else 0)), []).append(LineString(c[::-1] if t.get("oneway") == "-1" else c))
    for (n, k), g in sorted(G.items(), key=lambda q: (q[0][1], q[0][0])):
        m = shapely.line_merge(shapely.multilinestrings(g), directed=k > 7); i = names.setdefault(n, len(names))
        for l in (m.geoms if hasattr(m, "geoms") else [m]):
            p = np.round(shapely.get_coordinates(l.simplify(1.5))).astype("i4"); p = p[np.r_[True, np.any(np.diff(p, axis=0) != 0, axis=1)]]
            if len(p) > 1: L.append((p, i, k))
    d = np.vstack([np.diff(p, axis=0, prepend=[[0, 0]]) for p, _, _ in L]).astype("<i4"); pack("streets", dict(p=split(d.T.copy()), n=np.array([len(p) for p, _, _ in L]).astype("<u2"), i=np.array([i for _, i, _ in L]).astype("<u2"), k=np.array([k for _, _, k in L]).astype("u1")), dict(names=list(names))); print(len(L), "lines", len(d), "points", len(names), "names")
def index():
    """What the page loads first: every packed block with the hash that is part of its file name, and the names of places."""
    have = {p.name.split(".")[0]: hash8(p) for p in sorted(PACK.glob("*_*.bin.gz"))}; U = shapely.prepared.prep(shapely.union_all([box(i * C, j * C, i * C + C, j * C + C) for i, j in (map(int, h.split("_")) for h in have)]).buffer(400)); names = [q for q in json.loads((WORK / "places.json").read_text()) if U.contains(Point(q[1], q[2]))]
    tag = hashlib.sha256(b"".join(hash8(OUT / n).encode() for n in ("wide.bin.gz", "sat.webp", "homes.bin.gz", "roads.bin.gz", "streets.bin.gz", "landmarks.json") if (OUT / n).exists())).hexdigest()[:8]; (OUT / "index.json").write_text(json.dumps(dict(tag=tag, base=PUBLIC + STORE + "/", cells=have, places=names, find=hash8(OUT / "find.bin.gz") if (OUT / "find.bin.gz").exists() else ""), ensure_ascii=False, separators=(",", ":"))); print(len(have), "blocks", len(names), "names", (OUT / "index.json").stat().st_size, "bytes; total MB", round(sum(p.stat().st_size for p in PACK.glob("*_*.bin.gz")) / 1e6, 1), "tag", tag)
def hash8(p): return hashlib.sha256(p.read_bytes()).hexdigest()[:8]
def report():
    """The counts quoted in RESULTS.md, read from the files the page loads and from the built blocks."""
    kb = sorted(round(p.stat().st_size / 1e3) for p in PACK.glob("*_*.bin.gz")); mb = lambda ps: round(sum(p.stat().st_size for p in ps) / 1e6, 1)
    with Pool(4) as p: S = p.map(tally, files(), chunksize=8)
    n = {k: int(sum(s[k] for s in S)) for k in S[0]}; b = gzip.decompress((OUT / "roads.bin.gz").read_bytes()); r = json.loads(b[4:4 + int.from_bytes(b[:4], "little")])["arrays"]["n"][1][0]
    out = dict(blocks=len(kb), area_km2=len(kb) * C * C // 10 ** 6, **n, blocks_mb=mb(PACK.glob("*_*.bin.gz")), first_load_mb=mb(OUT.glob("*")), block_kb=dict(median=kb[len(kb) // 2], largest=kb[-1]), traffic_routes=r, place_names=len(json.loads((OUT / "index.json").read_text())["places"])); (ROOT / "results").mkdir(exist_ok=True); (ROOT / "results" / "build.json").write_text(json.dumps(out, indent=1) + "\n"); print(json.dumps(out))
def tally(p): R = pickle.load(open(p, "rb")); return dict(buildings=len(R["bld"]), roofs_from_the_survey=sum(b["src"] == "survey" for b in R["bld"]), trees=int((R["trees"] > 0).sum()), bridges=len(R["bridges"]), street_lamps=len(R["lamps"]), traffic_signals=len(R["signals"]))
if __name__ == "__main__":
    for c in sys.argv[1:]: t = time.time(); dict(wide=wide, homes=homes, roads=roads, streets=streets, index=index, report=report)[c](); print(c, f"{time.time() - t:.0f}s", flush=True)
