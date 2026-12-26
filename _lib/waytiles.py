"""Road and path lines for the 3D maps, in tiles of 4 km: read by fun-and-games/shared/ways.js, which draws crisp road edges from them and sends cars along them.

write(lines, folder): lines are (flags, width in metres, points in the page's local frame). Writes <i>_<j>.bin.gz and index.json with a hash of each tile.
In a tile, k holds the flags, w the width in decimetres, n the number of points of each line, and p the points in decimetres from the tile's corner, as steps from the one before, in byte planes."""
import gzip, hashlib, json, time
import numpy as np, shapely
from shapely.geometry import LineString, box
ONE, KERB, TUNNEL, BRIDGE, MAIN, SERVICE, FOOT = 1, 2, 4, 8, 16, 32, 64
SIZE = 4000
def pack(arrays, meta):
    h, blob = {}, b""
    for k, a in arrays.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    j = json.dumps(dict(arrays=h, meta=meta)).encode(); j += b" " * (-(len(j) + 4) % 8); return gzip.compress(np.uint32(len(j)).tobytes() + j + blob, 9, mtime=0)
def kerbs(lines, tags, near=13):
    """Adds KERB to the streets that have a sidewalk of their own beside them, mapped as a separate path. tags: OpenStreetMap's, one dict for each line."""
    T = shapely.STRtree([LineString(p) for (k, w, p), t in zip(lines, tags) if t.get("footway") == "sidewalk"]); out = []
    for (k, w, p), t in zip(lines, tags):
        if not k & (FOOT | SERVICE | TUNNEL | KERB) and t.get("sidewalk") not in ("no", "none") and len(T): g = LineString(p); k |= KERB * (sum(len(T.query(g.interpolate(f, normalized=True), predicate="dwithin", distance=near)) > 0 for f in (.2, .5, .8)) > 1)
        out.append((k, w, p))
    return out
def write(lines, folder, keep=None, tol=.08):
    folder.mkdir(parents=True, exist_ok=True); B = {}
    for k, w, p in lines:
        g = LineString(p); x0, y0, x1, y1 = g.bounds
        for i in range(int(x0 // SIZE), int(x1 // SIZE) + 1):
            for j in range(int(y0 // SIZE), int(y1 // SIZE) + 1):
                if keep is not None and (i, j) not in keep: continue
                q = box(i * SIZE, j * SIZE, (i + 1) * SIZE, (j + 1) * SIZE); part = g if q.contains(g) else g.intersection(q); part = shapely.line_merge(part) if part.geom_type == "MultiLineString" else part
                for s in shapely.get_parts(part):
                    if s.geom_type == "LineString" and (s := s.simplify(tol)).length > 1: B.setdefault((i, j), []).append((k, w, np.asarray(s.coords)[:, :2]))
    index, total = {}, 0
    for f in folder.glob("*.bin.gz"): f.unlink()
    for (i, j), L in sorted(B.items()):
        P = [np.round((p - [i * SIZE, j * SIZE]) * 10).astype("i4") for _, _, p in L]; P = np.vstack([np.vstack([p[:1], np.diff(p, axis=0)]) for p in P]).T.astype("<i4")
        z = pack(dict(p=np.frombuffer(P.tobytes(), "u1").reshape(-1, 4).T.copy().ravel(), n=np.array([len(p) for _, _, p in L], "u2"), k=np.array([k for k, _, _ in L], "u1"), w=np.array([min(255, round(w * 10)) for _, w, _ in L], "u1")), dict(tile=[i, j], size=SIZE))
        (folder / f"{i}_{j}.bin.gz").write_bytes(z); index[f"{i}_{j}"] = hashlib.sha256(z).hexdigest()[:8]; total += len(z)
    (folder / "index.json").write_text(json.dumps(dict(size=SIZE, source="OpenStreetMap contributors, ODbL 1.0", made=time.strftime("%Y-%m-%d"), tiles=index), separators=(",", ":")))
    print(len(index), "tiles,", sum(map(len, B.values())), "lines,", round(total / 1e6, 2), "MB, largest", round(max((folder / f"{k}.bin.gz").stat().st_size for k in index) / 1e3), "KB")
