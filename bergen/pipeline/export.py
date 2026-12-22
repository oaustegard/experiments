"""Pack everything into the page's data folder: scene.json (small things) and *.bin.gz (typed arrays with a JSON header)."""
import gzip, json, pickle
import cv2, numpy as np, shapely
from scipy.spatial import cKDTree
from shapely.geometry import box
import grid, osm, spans
from common import *

def pack(name, arrays, meta=None):
    h, blob = {}, b""
    for k, a in arrays.items():
        a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    j = json.dumps(dict(arrays=h, meta=meta or {})).encode(); j += b" " * (-(len(j) + 4) % 8)
    raw = np.uint32(len(j)).tobytes() + j + blob; z = gzip.compress(raw, 9); (OUT / f"{name}.bin.gz").write_bytes(z)
    print(f"{name}: {len(raw)/1e6:.1f} MB raw, {len(z)/1e6:.2f} MB gz", flush=True)
def delta(i):   # index streams compress far better as differences
    i = i.ravel().astype("i4"); return np.diff(i, prepend=0).astype("i4")
def split(a):   # byte planes: high bytes compress well on their own
    return np.frombuffer(np.ascontiguousarray(a).tobytes(), "u1").reshape(-1, a.dtype.itemsize).T.copy()

def reorder(V, F):
    """Vertices in first-use order, triangles sorted along a coarse curve, so deltas stay small."""
    c = V[F].mean(1); q = ((c[:, :2] - V[:, :2].min(0)) / 12).astype(int); o = np.lexsort((q[:, 0] * (1 - 2 * (q[:, 1] % 2)), q[:, 1])); F = F[o]
    u, first, inv = np.unique(F.ravel(), return_index=True, return_inverse=True); rank = np.argsort(np.argsort(first))
    return u[np.argsort(first)], rank[inv].reshape(-1, 3)

saved = lambda n, empty: json.loads((WORK / n).read_text()) if AREA == "bergen" else empty     # photographs were only read for the centre

def terrain():
    T = np.load(WORK / "terrain.npz"); V, N, F = T["v"].astype("f8"), T["n"], T["f"].astype(int); cen = V[F].mean(1)
    ins = lambda b: (cen[:, 0] > b[0]) & (cen[:, 0] < b[2]) & (cen[:, 1] > b[1]) & (cen[:, 1] < b[3])
    ci, mi = ins(CORE), ins(MID); lv = np.where(ci, 0, np.where(mi, 1, 2)); size = np.array([400, 1000, 8000])[lv]
    key = lv * 10**8 + np.floor((cen[:, 0] + 40000) / size).astype(int) * 10**4 + np.floor((cen[:, 1] + 40000) / size).astype(int)
    P, Nn, I, tiles = [], [], [], []; nv = ni_ = 0
    for k in np.unique(key):
        f = F[key == k]; u, g = reorder(V, f); v = V[u]; l = int(lv[key == k][0]); lo, hi = v.min(0), v.max(0); o = np.round((lo + hi) / 2, 2)
        s = max(.005, float((hi - lo).max()) / 2 / 32000)
        P.append(np.round((v - o) / s).astype("i2")); Nn.append(np.round(N[u] * 127).astype("i1")); I.append(delta(g)); tiles.append([l, *o.tolist(), s, nv, len(v), ni_, g.size, float(lo[2]), float(hi[2])]); nv += len(v); ni_ += g.size
    land = V[T["coast"]]; cz = land.astype("f4").reshape(-1, 6)
    P = np.vstack(P); pack("terrain", dict(p=split(P.T.reshape(3, -1)), n=np.vstack(Nn).T.copy(), i=split(np.concatenate(I)), coast=cz), dict(tiles=tiles)); print(" terrain tiles", len(tiles), "verts", nv, "tris", ni_ // 3)

def summit():
    """What stands on the top of Håøy, read off the survey at 25 cm, and the path up from the car park."""
    G = grid.load("dtmt05"); at = lambda x, y: float(G.at(x, y)[0]); r = lambda *v: [round(float(q), 2) for q in v]
    ways = {e["id"]: np.array(c) for e, t, c in osm.lines("way") if e["id"] in TRAIL}; p = np.vstack([ways[TRAIL[0]][::-1], ways[TRAIL[1]], ways[TRAIL[2]]])
    p = np.vstack([p, [-3602.5, 17104.5], [-3608.8, 17109.6]]); p = p[np.r_[True, np.hypot(*np.diff(p, axis=0).T) > .5]]
    return dict(box=HILL, pole=r(-3612.05, 17108.75, 169.55, 178.55), yard=r(-3612.68, 17109.42, -3611.35, 17108.08), pillar=r(-3610.62, 17112.88, at(-3610.62, 17112.88), 1.22), stone=r(-3608.45, 17111.6, at(-3608.45, 17111.6), .78), trail=np.round(p, 1).tolist())
TRAIL = (19845177, 35027330, 35027332)      # OpenStreetMap ways, in the order they are walked; the first is drawn the other way round
CHURCH = ("church", "cathedral", "chapel", "monastery")
def style(b):
    t = b["tags"]; k = t.get("building", "yes"); a = b["poly"].area; h = b["zt"] - b["zb"]
    if k in CHURCH or t.get("amenity") == "place_of_worship" or t.get("historic") in ("castle", "tower", "fort", "church") or "tårn" in t.get("name", "").lower() or t.get("name") in ("Håkonshallen", "Rosenkrantztårnet"): return 4
    if k in ("garage", "garages", "shed", "carport", "hut", "boathouse", "roof", "service") or a < 28: return 5
    if k in ("industrial", "warehouse", "hangar") or a > 1500 and h < 9: return 3
    flat = b["slope"] < .06
    if flat and (a > 260 and h > 9 or h > 22): return 2
    if a < 260 and h < 13.5 and (k in ("house", "detached", "residential", "terrace", "semidetached_house", "yes", "apartments", "retail", "commercial")): return 0
    return 1

NAMED = dict(white=(.78, .77, .74), red=(.42, .07, .05), brown=(.22, .12, .08), yellow=(.66, .45, .14), grey=(.36, .36, .36), gray=(.36, .36, .36), black=(.04, .04, .045), blue=(.13, .22, .38), green=(.17, .28, .16), beige=(.6, .52, .4), orange=(.6, .25, .08), silver=(.5, .5, .52), pink=(.62, .38, .34), cream=(.7, .62, .46), tan=(.55, .42, .27), maroon=(.23, .04, .04), darkgrey=(.13, .13, .14), lightgrey=(.55, .55, .55), darkred=(.25, .04, .03), slate=(.09, .1, .12))
def named(s):
    if not s: return None
    s = s.lower().replace("_", "").replace("-", "")
    if s.startswith("#") and len(s) == 7: v = np.array([int(s[i:i+2], 16) for i in (1, 3, 5)]) / 255; return tuple(np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4))
    return NAMED.get(s)

# Linear reflectance and share. Nobody has recorded colours at Flatøy, so a made-up but steady mix of what such islands are painted.
TONES = dict(white=(.76, .75, .71), offwhite=(.68, .64, .54), ochre=(.58, .37, .11), yellow=(.68, .53, .25), red=(.31, .05, .032), grey=(.3, .31, .31), pale=(.52, .53, .52), blue=(.2, .27, .33), black=(.045, .045, .047), brown=(.15, .08, .043), green=(.2, .26, .17), wood=(.3, .24, .18))
MIX = dict(house=dict(white=46, offwhite=9, ochre=8, yellow=9, red=11, grey=8, blue=3, black=3, brown=2, green=1), cabin=dict(red=24, brown=20, white=22, black=8, grey=12, ochre=8, wood=6), boat=dict(red=40, white=22, grey=16, wood=12, brown=5, ochre=5), barn=dict(red=60, white=28, grey=12), works=dict(pale=42, white=26, blue=20, grey=12), block=dict(white=42, offwhite=20, grey=16, pale=14, ochre=8))
KIND = dict(boathouse="boat", cabin="cabin", hut="cabin", barn="barn", farm_auxiliary="barn", industrial="works", warehouse="works", hangar="works", transportation="works", greenhouse="works", parking="works", apartments="block", office="block", school="block", retail="block", commercial="block", civic="block", kindergarten="block", hotel="block")
def paint(B, st, c, s2, red, wall, roof, hw, hr):
    """Wall and roof colours where neither photographs nor map tags give any."""
    rng = np.random.default_rng(11); kind = np.array([KIND.get(b["tags"].get("building"), "house") for b in B]); small = np.array([b["tags"].get("building") in ("garage", "garages", "shed", "carport", "service", "roof", "yes") and b["poly"].area < 90 for b in B]); area = np.array([b["poly"].area for b in B]); kind[(kind == "house") & (st == 3) & (area > 900)] = "works"
    for i in np.nonzero(~hw)[0]:
        m = MIX[kind[i]]; w = np.array(list(m.values()), float); wall[i] = np.array(TONES[list(m)[rng.choice(len(m), p=w / w.sum())]]) * rng.uniform(.9, 1.08)
        if kind[i] == "works" and st[i] == 4: wall[i] = TONES["white"]
    wall[~hw & (st == 4)] = TONES["white"]
    # a garage or shed takes the colour of the house it stands by, and the houses of one terrace share theirs
    row = np.array([b["tags"].get("building") in ("terrace", "semidetached_house") for b in B]); own = np.nonzero(~small)[0]; tr = cKDTree(c[own]); d, n = tr.query(c[small], distance_upper_bound=45); k = np.isfinite(d) & (rng.random(len(d)) < .85); wall[np.nonzero(small)[0][k]] = wall[own[n[k]]]
    ids = np.nonzero(row)[0]; q = shapely.STRtree([B[i]["poly"].buffer(.6) for i in ids]); a, b = q.query([B[i]["poly"] for i in ids], predicate="intersects"); from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    lab = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(ids),) * 2))[1]; first = {}
    for i, l in zip(ids, lab): wall[i] = wall[first.setdefault(l, i)]
    # roofs: big ones fill whole satellite pixels and show their own colour; the rest are dark tiles or slate, red where the satellite sees more red than blue
    pit = np.array([b["slope"] > .2 for b in B]); hot = red + rng.normal(0, .05, len(B)); lim = np.quantile(hot[pit], .74); u = rng.uniform(.75, 1.25, (len(B), 1))
    roof[:] = np.where((hot > lim)[:, None], np.array([.24, .075, .04]), np.array([.075, .078, .085])) * u; roof[~pit] = (np.array([.13, .135, .14]) * u)[~pit]
    for i in np.nonzero(area > 700)[0]:
        x0, y0, x1, y1 = B[i]["poly"].bounds; X, Y = np.meshgrid(np.arange(np.floor(x0 / 10) * 10 + 5, x1, 10), np.arange(np.floor(y0 / 10) * 10 + 5, y1, 10)); g = B[i]["poly"].buffer(-6); k = shapely.contains_xy(g, X, Y)
        if k.sum() >= 2: roof[i] = np.median(s2[((FAR[3] - Y[k]) / 10).astype(int), ((X[k] - FAR[0]) / 10).astype(int), :3], axis=0) / 1e4 * .95
    hw[:] = True; hr[:] = True

def buildings():
    B = pickle.load(open(WORK / "buildings.pkl", "rb")); C = saved("colours.json", {}); rng = np.random.default_rng(7)
    land = pickle.load(open(WORK / "land.pkl", "rb"))
    B = [b for b in B if b["poly"].area > 9]
    c = np.array([b["poly"].centroid.coords[0] for b in B]); st = np.array([style(b) for b in B])
    s2 = np.load(RAW / "s2.npy").astype("f4"); r = np.clip((FAR[3] - c[:, 1]) / 10, 0, 3999).astype(int); q = np.clip((c[:, 0] - FAR[0]) / 10, 0, 3999).astype(int); sr = s2[r, q]
    red = (sr[:, 0] - sr[:, 2]) / (sr[:, 0] + sr[:, 2] + 1)
    wall = np.zeros((len(B), 3)); roof = np.zeros((len(B), 3)); hw = np.zeros(len(B), bool); hr = hw.copy()
    gain = 1.25
    for i, b in enumerate(B):
        d = C.get(b["id"], {})
        if d.get("nw", 0) >= 14: wall[i] = np.array(d["wall"]) * gain; hw[i] = True
        elif named(b["tags"].get("building:colour")): wall[i] = named(b["tags"]["building:colour"]); hw[i] = True
        if d.get("nr", 0) >= 14: roof[i] = np.array(d["roof"]) * 1.0; hr[i] = True
        elif named(b["tags"].get("roof:colour")): roof[i] = named(b["tags"]["roof:colour"]); hr[i] = True
    # walls seen nearly edge-on or in shadow come out too dark: lift to a floor that keeps the hue
    y = wall @ [.21, .72, .07]; k = hw & (y < .12); wall[k] *= (.12 / np.maximum(y[k], .01))[:, None] ** .6
    fac = {f["id"]: f["paint"] for f in saved("facades.json", [])}
    for i, b in enumerate(B):
        if b["id"] in fac: wall[i] = (np.array(fac[b["id"]]) / 255) ** 2.2 * 1.25; hw[i] = True
    print("walls with a recorded colour %.0f%% of core" % (100 * hw[[b["fine"] for b in B]].mean()))
    if AREA != "bergen": paint(B, st, c, s2, red, wall, roof, hw, hr)
    wall = np.clip(wall, .02, .82); roof = np.clip(roof, .015, .5)
    # unseen buildings borrow from a random nearby seen one of the same style
    for s in range(6):
        for has, col in ((hw, wall), (hr, roof)):
            src = np.nonzero(has & (st == s))[0]; dst = np.nonzero(~has & (st == s))[0]
            if len(src) < 8: src = np.nonzero(has)[0]
            _, nn = cKDTree(c[src]).query(c[dst], k=min(24, len(src))); pick = src[nn[np.arange(len(dst)), rng.integers(0, nn.shape[1], len(dst))]]; col[dst] = col[pick] * rng.uniform(.9, 1.1, (len(dst), 1))
    # satellite tint decides tile red or slate for unseen pitched roofs
    pit = ~hr & np.array([b["slope"] > .2 for b in B]); tile = pit & (red > .2)
    roof[tile] = np.array([.33, .1, .05]) * rng.uniform(.75, 1.2, (tile.sum(), 1)); sl = pit & ~tile; roof[sl] = np.array([.1, .105, .115]) * rng.uniform(.7, 1.5, (sl.sum(), 1))
    # small unseen wooden houses: Bergen paints most of them white
    w = ~hw & (st == 0); u = rng.random(len(B)); wall[w & (u < .62)] = np.array([.74, .73, .7])
    print("styles", np.bincount(st))
    fh = np.array([2.75, 3.5, 3.45, 4.5, 6, 3])[st]
    zb = np.array([b["zb"] for b in B]); zmin = np.array([b["zmin"] for b in B]); zt = np.array([b["zt"] for b in B])
    wet = np.array([not land.contains(shapely.Point(p)) for p in c]); zmin = np.where(wet, -2.5, zmin - .8)
    key = [(int(np.floor(x / 400)), int(np.floor(y / 400))) for x, y in c]
    T, P, I, W, bi, tiles = {}, [], [], [], [], []
    for i, k in enumerate(key): T.setdefault(k, []).append(i)
    nv = nt = nw = 0
    for k in sorted(T):
        ids = T[k]; o = np.array([k[0] * 400 + 200, k[1] * 400 + 200, round(float(np.median(zb[ids])), 1)]); vs, fs, bs, ws, wb = [], [], [], [], []; n = 0
        for i in ids:
            b = B[i]; v = b["v"].astype("f8"); f = b["f"]; e = v[f]; ok = np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1e-3; f = f[ok]
            u, g = reorder(v, f) if len(f) else (np.zeros(0, int), np.zeros((0, 3), int)); vs.append(v[u]); fs.append(g + n); bs.append(np.full(len(u), i)); n += len(u)
            ws.append(b["walls"]); wb.append(np.full(len(b["walls"]), i))
        v = np.vstack(vs) - o; g = np.vstack(fs); w = np.vstack(ws).astype("f8"); w[:, [0, 2]] -= o[0]; w[:, [1, 3]] -= o[1]; w[:, 4:6] -= o[2]
        P.append(np.round(v * 80).astype("i2")); I.append(delta(g)); bi.append(np.concatenate(bs)); W.append((np.round(np.column_stack([w[:, :6] * 80, np.minimum(w[:, 6:8], 400) * 80])).astype("i2"), np.concatenate(wb)))
        tiles.append([*o.tolist(), nv, len(v), nt, g.size, nw, len(w), float(zmin[ids].min()), float(zt[ids].max()) + 3]); nv += len(v); nt += g.size; nw += len(w)
    pack("buildings", dict(p=split(np.vstack(P).T.copy()), i=split(np.concatenate(I)), b=split(delta(np.concatenate(bi))), w=split(np.vstack([a for a, _ in W]).T.copy()), wb=split(delta(np.concatenate([b for _, b in W]))),
         zb=np.round(zb * 20).astype("i2"), zmin=np.round(zmin * 20).astype("i2"), zt=np.round(zt * 20).astype("i2"), fh=np.round(fh * 40).astype("u1"), style=st.astype("u1"),
         wall=np.round(np.sqrt(wall) * 255).astype("u1").T.copy(), roof=np.round(np.sqrt(roof) * 255).astype("u1").T.copy()), dict(tiles=tiles))
    print(" building tiles", len(tiles), "roof verts", nv, "tris", nt // 3, "wall segs", nw)

def heights():
    h = np.load(WORK / "core_height1.npy"); land = np.load(WORK / "land1.npy"); r0 = MID[3] - CORE[3]; c0 = CORE[0] - MID[0]; l0 = land[r0:r0+3200, c0:c0+3200]; l1 = l0.astype('u1')
    for g, _ in pickle.load(open(WORK / 'lakes.pkl', 'rb')):      # nobody walks on the lakes either
        for q in osm.polys(g): cv2.fillPoly(l1, [np.round(np.column_stack([np.array(q.exterior.coords)[:, 0] - CORE[0], CORE[3] - np.array(q.exterior.coords)[:, 1]])).astype('i4')], 0)
    solid = np.load(WORK / "solid1.npy")
    B = pickle.load(open(WORK / "bridges.pkl", "rb"))
    a = cv2.resize(np.where(l0, h, -3).astype("f4"), (1600, 1600), interpolation=cv2.INTER_AREA); a = np.round(a * 50).astype("i2")
    m = np.load(WORK / "mid_height1.npy"); m8 = np.round(cv2.resize(np.where(land, m, -3).astype("f4"), (1000, 938), interpolation=cv2.INTER_AREA) * 20).astype("i2")
    dx = lambda q: np.diff(q, axis=1, prepend=0).astype("i2")
    dom = np.nan_to_num(np.array(grid.load("dom025").a)); 
    patches, meta = {}, []
    if AREA == "flatoy":      # finer grids outside CORE, finest first
        w = np.s_[MID[3] - HILL[3]:MID[3] - HILL[1], HILL[0] - MID[0]:HILL[2] - MID[0]]; g = np.where(land[w], m[w], -3).astype("f4")
        for box_, res, v in ((TOP, .5, np.array(grid.load("dtmt05").a)), (HILL, 2, cv2.resize(g, (g.shape[1] // 2, g.shape[0] // 2), interpolation=cv2.INTER_AREA))):
            patches[f"p{len(meta)}"] = split(dx(np.round(v * 50).astype("i2"))); meta.append(dict(box=box_, res=res, w=v.shape[1], h=v.shape[0], s=50))
    pack("height", dict(core=split(dx(a)), mid=split(dx(m8)), solid=np.packbits(solid), land=np.packbits(l1), **patches), dict(core=dict(box=CORE, res=2, w=1600, h=1600, s=50), mid=dict(box=MID, res=8, w=1000, h=938, s=20)) | (dict(patches=meta) if meta else {}))

def objects():
    O = pickle.load(open(WORK / "objects.pkl", "rb")); H1 = grid.Grid(np.load(WORK / "core_height1.npy"), CORE, 1); rng = np.random.default_rng(3)
    t = O["trees"]; z = H1.at(t[:, 0], t[:, 1]); s2 = np.load(RAW / "s2.npy").astype("f4"); r = ((FAR[3] - t[:, 1]) / 10).astype(int); q = ((t[:, 0] - FAR[0]) / 10).astype(int); nir = s2[r, q, 3]
    if AREA == "bergen": hill = z > 45; con = (hill & (nir < np.percentile(nir[hill], 45)) & (t[:, 2] > 6) | hill & (rng.random(len(t)) < .12) & (t[:, 2] > 6)).astype(int)
    else:       # 0 leafy, 1 spruce, 2 pine, 3 juniper
        k = (t[:, 0] < CORE[0]) | (t[:, 1] > CORE[3]); mh = grid.Grid(np.load(WORK / "mid_height1.npy", mmap_mode="r"), MID, 1); z[k] = mh.at(t[k, 0], t[k, 1]); s = O["shrubs"]; zs = grid.load("dtmt05").at(s[:, 0], s[:, 1])
        t = np.vstack([t[:, :4], s]); z = np.concatenate([z, zs]); con = np.concatenate([O["kind"], np.full(len(s), 3)])
    rad = np.where((con > 0) & (con < 3), np.minimum(t[:, 3], .2 * t[:, 2] + .6), t[:, 3]); rad = np.where(con == 2, np.minimum(np.maximum(rad, .17 * t[:, 2] + .5), 4.2), rad); o = np.lexsort((t[:, 0], np.floor(t[:, 1] / 100), np.floor(t[:, 0] / 100)))
    mv = [0, 0] if AREA == "bergen" else [(CORE[0] + CORE[2]) / 2, (CORE[1] + CORE[3]) / 2]      # decimetres in 16 bits reach 3.2 km: farther areas count from their own middle, given as meta.origin
    q4 = np.column_stack([(t[:, 0] - mv[0]) * 10, (t[:, 1] - mv[1]) * 10, z * 20, t[:, 2] * 10, rad * 100, con])[o]; assert np.abs(q4).max() < 32767; more = {}
    if AREA != "bergen": import woods; more = dict(woods=woods.cover())
    pack("trees", dict(t=split(np.round(q4).astype("i2").T.copy()), **more), dict(n=len(t), conifers=int(((con > 0) & (con < 3)).sum())) | ({} if AREA == "bergen" else dict(origin=mv, kinds=np.bincount(con).tolist())))
    return O
def main():
    terrain(); buildings(); heights(); O = objects(); R = json.load(open(WORK / "routes.json"))
    H1 = grid.Grid(np.load(WORK / "core_height1.npy"), CORE, 1); rd = lambda v, n=2: [round(float(x), n) for x in v]
    near = lambda c: np.hypot(c[0] - 100, c[1] - 50) < 1500 or AREA != "bergen"
    around = box(*CORE) if AREA == "bergen" else shapely.union(box(*CORE), box(*MARINA)); dom = grid.load("dom025"); D2 = dom if AREA == "bergen" else grid.load("domm025")
    R["parked"] = [rd([c[0], c[1], H1.at(c[0], c[1])[0], c[4], c[2], c[5]]) for c in O["cars"] + [c for c in O["cars_other"] if c[6] > .74 and 3.7 < c[2] < 5.4 and 1.6 < c[3] < 2.4] if near(c)]
    from shapely.geometry import Point
    piers = [g for _, t, g in osm.areas("area") if t.get("man_made") == "pier" and around.intersects(g)]
    pl = [shapely.LineString(c).buffer(1.3, cap_style="flat") for _, t, c in osm.lines("way") if t.get("man_made") == "pier" and not (len(c) > 3 and np.allclose(c[0], c[-1])) and around.intersects(shapely.LineString(c))]
    P = []; land = pickle.load(open(WORK / "land.pkl", "rb"))
    for g in piers + pl:
        for p in osm.polys(g.difference(land.buffer(-.5))):
            p = p.simplify(.15)
            if p.area < 5: continue
            q = np.array([p.representative_point().coords[0]] + [p.exterior.interpolate(s, normalized=True).coords[0] for s in np.linspace(0, 1, 12)]); z = float(np.clip(np.nanmedian((dom if q[0, 0] > CORE[0] else D2).at(q[:, 0], q[:, 1])), .5, 3.2)); P.append(dict(z=round(z, 2), r=np.round(np.array(p.exterior.coords)[:-1], 2).tolist(), h=[np.round(np.array(i.coords)[:-1], 2).tolist() for i in p.interiors]))
    R["piers"] = P
    R["boats"] = [rd(b[:6]) for b in O["boats"] if b[6] > .5 and 1.7 < b[2] / b[3] < 7 and .7 < b[5] < 28 and b[2] < 130 and not (AREA == "bergen" and b[0] < -600 and b[1] > 480) and near(b)]
    R["bridges"] = [dict(w=round(float(b["w"]), 1), k=b["kind"], p=np.round(b["p"], 2).tolist(), g=np.round(b["ground"], 1).tolist()) for b in pickle.load(open(WORK / "bridges.pkl", "rb"))]
    R["lakes"] = [dict(z=round(max(z, .7) + .1, 2), r=np.round(np.array(p.simplify(.6).exterior.coords)[:-1], 1).tolist(), h=[np.round(np.array(i.coords)[:-1], 1).tolist() for i in p.interiors]) for g, z in pickle.load(open(WORK / "lakes.pkl", "rb")) for p in osm.polys(g)]
    R["facades"] = [{k: v for k, v in f.items() if k not in ("id", "paint", "photo_h", "survey_h")} for f in saved("facades.json", [])]
    if AREA != "bergen": R["spans"] = spans.load(); R["hill"] = summit()
    R["origin"] = ORIGIN; R["core"] = CORE; R["mid"] = MID; R["far"] = FAR
    (OUT / "scene.json").write_text(json.dumps(R, separators=(",", ":"), ensure_ascii=False)); print("scene.json", (OUT / "scene.json").stat().st_size / 1e6, "parked", len(R["parked"]), "boats", len(R["boats"]), "piers", len(P), "lakes", len(R["lakes"]))
    for n, q in (("groundA", 84), ("groundB", 82), ("hill", 84)):
        im = cv2.imread(str(OUT / f"{n}.png")) if (OUT / f"{n}.png").exists() else None
        if im is not None: cv2.imwrite(str(WORK / f"{n}.png"), im); cv2.imwrite(str(OUT / f"{n}.webp"), im, [cv2.IMWRITE_WEBP_QUALITY, q]); (OUT / f"{n}.png").unlink()
if __name__ == "__main__": main()
