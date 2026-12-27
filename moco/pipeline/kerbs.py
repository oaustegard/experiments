"""Which edges of the county's roads have a kerb. The District surveyed its kerbs; Montgomery County has no such list, so they are read from the state's aerial photo, taken before the leaves come out: a concrete gutter is a thin pale line along the asphalt.

  python3 kerbs.py strips [I,J ...] [1/3]    work/kerbs/I_J.npz: the photo straightened along the surveyed edge of every road, in windows of 24 m, and what is on record beside each; 1/3 does every third block
  python3 kerbs.py train               work/kerbs/net.pt, a small neural net, from windows whose surroundings leave little doubt: a sidewalk within 3.5 m outside the rural areas, or no sidewalk within 15 m in the rural ones; then a test on stretches judged by eye
  python3 kerbs.py find [I,J ...]      raw/edges/I_J.kerbs, the lines of the edges with a kerb, for edges.py tiles

Run it after edges.py build, which leaves the outlines it needs."""
import sys, time
import edges as E
from edges import *
from pyproj import Transformer
PHOTO, TILES = "https://mdgeodata.md.gov/imagery/rest/services/SixInch/SixInchImagery2023_2024_2025/MapServer/tile", WORK / "kerbs"
ZERO, WIDE = (-20037700., 30241100.), 512; LEVEL, RES = 14, 0.14929107082380833
ALONG, ACROSS, STEP = np.arange(-12, 12, .25) + .125, np.arange(-2.4, 1.2, .12) + .06, 24.
CURB, OPEN = {"COG", "COGOB", "COS", "COSOB", "CO", "2SC", "EC", "HC", "HSC", "SC", "2S", "S", "3S"}, {"K", "KNT", "YD", "RCS", "OTHER"}       # inlets that sit in a kerb, and those of ditches
SHIFT, CHECK = -.65, ROOT / "results" / "kerbs-check.json"       # the score at which a kerb and none are as likely; 37 stretches of about 120 m judged by eye, from blocks the net does not learn from
TR = Transformer.from_crs(EPSG, 3857, always_xy=True)
def tile(k, level=LEVEL):
    f = RAW / "aerial" / str(level) / f"{k[0]}_{k[1]}.jpg"
    if not f.exists():
        try: b = E.get(f"{PHOTO}/{level}/{k[1]}/{k[0]}", tries=3)
        except OSError as e:
            if getattr(e, "code", 0) != 404: return k, None        # not kept, so the next run asks again
            b = b""
        f.write_bytes(b)
    b = f.read_bytes(); return k, cv2.imdecode(np.frombuffer(b, "u1"), 1) if b else None
def look(p, level=LEVEL):
    """The photo's colours at points of the local frame."""
    X, Y = TR.transform(p[..., 0] + ORIGIN[0], p[..., 1] + ORIGIN[1]); r = RES * 2 ** (LEVEL - level); u, v = (X - ZERO[0]) / r, (ZERO[1] - Y) / r; a, b = (u // WIDE).astype("i4"), (v // WIDE).astype("i4"); key = a.astype("i8") << 32 | b; out = np.zeros(u.shape + (3,), "u1"); K = np.unique(key)
    with ThreadPoolExecutor(8) as ex: P = dict(ex.map(lambda q: tile((int(q >> 32), int(q & 0xffffffff)), level), K))
    for q in K:
        a0, b0 = int(q >> 32), int(q & 0xffffffff); pic = P[a0, b0]
        if pic is not None: m = key == q; out[m] = pic[(v[m] - b0 * WIDE).astype(int), (u[m] - a0 * WIDE).astype(int)]
    return out
def windows(k):
    """Windows along the outlines of the county's roads: ring, place on it, points, and the direction out of the road."""
    i, j = map(int, k.split("_")); g = made(i, j); D = pickle.loads((FETCHED / f"{k}.pkl").read_bytes()); county = merge([shape(r) for c, r in D["mc"] if c == 1201]).buffer(1); shapely.prepare(county); drives = merge([g["light"], g["car"].difference(g["road"].buffer(.3))]).buffer(.8); shapely.prepare(drives); b = box(i * C, j * C, i * C + C, j * C + C); shapely.prepare(b); out = []; rings = [r for p in areas(g["road"]) for q in [shapely.geometry.polygon.orient(p)] for r in (q.exterior, *q.interiors)]
    for n, r in enumerate(rings):
        if r.length < 12: continue
        m = max(1, round(r.length / STEP)); s = (np.arange(m) + .5) * r.length / m; q = shapely.get_coordinates(shapely.line_interpolate_point(r, s)); ok = shapely.contains_xy(b, *q.T) & shapely.contains_xy(county, *q.T)
        for c in np.nonzero(ok)[0]:
            u = (s[c] + ALONG) % r.length; p = shapely.get_coordinates(shapely.line_interpolate_point(r, u)); d = np.roll(p, -4, 0) - np.roll(p, 4, 0); d[:4], d[-4:] = d[4], d[-5]; d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; free = ~shapely.contains_xy(drives, *p.T)
            if free.mean() > .35: out.append((n, s[c], p, np.column_stack([d[:, 1], -d[:, 0]]), free))
    return rings, out, g
CODE = {"Rural": 0, "Suburban": 1, "Urban": 2}; REC = None
def facts(k, W0, g):
    """For each window: metres to the nearest sidewalk, the county's kind of area, width of the shoulder on record, and inlets of either sort within 2.5 m of the edge."""
    global REC
    if REC is None:
        R = pickle.loads((FETCHED / "records.pickle").read_bytes()); I = R["inlets"]; REC = dict(code=[(CODE[q["ROADCODE"]], shape(r)) for q, r in R["code"]], curb=shapely.STRtree(shapely.points([p for q, p in I if q["INLET_TYPE"] in CURB])), open=shapely.STRtree(shapely.points([p for q, p in I if q["INLET_TYPE"] in OPEN]))); L = [(p, q) for q, P in R["roads"] for p in P if len(p) > 1]; REC["w"] = np.array([[(q["SHOULDER_WD_LT"] or 0), (q["SHOULDER_WD_RT"] or 0)] for _, q in L]) * .3048; REC["road"] = shapely.STRtree([LineString(p) for p, _ in L])
    mid = np.array([w[2][len(ALONG) // 2] for w in W0]); P = shapely.points(mid); strip = [p for p in areas(g["paved"]) if p.length > 25 and 4 * p.area / p.length < 9]; walk = shapely.distance(merge(strip), P) if strip else np.full(len(P), 99.); code = np.full(len(P), 1)
    for c, a in REC["code"]: code[shapely.contains(a, P)] = c
    near = np.full(len(P), -1); a, b = REC["road"].query_nearest(P, max_distance=16, all_matches=False); near[a] = b; w = REC["w"][near].max(1) * (near >= 0); L = shapely.linestrings([q[2] for q in W0]); n = [np.bincount(REC[t].query(L, predicate="dwithin", distance=2.5)[0], minlength=len(P)) for t in ("curb", "open")]; return np.column_stack([np.minimum(np.nan_to_num(walk, nan=99.), 99), code, w, near >= 0, *n]).astype("f4")
def strips(k, level=LEVEL):
    f = TILES / f"{k}.npz"
    if f.exists(): return 0
    rings, W0, g = windows(k)
    if not W0: np.savez(f, a=np.zeros((0, len(ALONG), len(ACROSS), 3), "u1")); return 0
    p, n = np.stack([w[2] for w in W0]), np.stack([w[3] for w in W0]); a = look(p[:, :, None] + n[:, :, None] * ACROSS[None, None, :, None], level); t = f.with_suffix(".part.npz"); np.savez_compressed(t, a=a, ring=[w[0] for w in W0], at=[w[1] for w in W0], free=np.stack([w[4] for w in W0]), mid=p[:, len(ALONG) // 2], facts=facts(k, W0, g)); t.rename(f); return len(W0)
def net():
    from torch import nn
    b = lambda i, o, s: [nn.Conv2d(i, o, 3, s, 1), nn.BatchNorm2d(o), nn.ReLU()]; return nn.Sequential(*b(3, 16, 1), *b(16, 24, (2, 1)), *b(24, 32, 2), *b(32, 48, 2), nn.Dropout2d(.1), nn.Conv2d(48, 1, 1), nn.AdaptiveAvgPool2d((1, None)), nn.Flatten(), nn.Linear(len(ACROSS) // 4 + (len(ACROSS) % 4 > 0), 1))
def ready(a):
    """Colours as the difference from the asphalt of the same window, so that neither the light of the day nor the age of the asphalt matters much."""
    import torch
    x = a.astype("f4"); m = np.median(x[:, :, 2:12].reshape(len(x), -1, 3), 1)[:, None, None]; return torch.from_numpy(((x - m) / 32).transpose(0, 3, 1, 2))
def sure(f, free): return np.where(free.mean(1) < .8, -1, np.where((f[:, 1] > 0) & (f[:, 0] < 3.5), 1, np.where((f[:, 1] == 0) & (f[:, 0] > 15) & (f[:, 4] == 0), 0, -1)))
def train(B, out=None, seconds=45, seed=0):
    import torch
    torch.manual_seed(seed); r = np.random.default_rng(seed); X, Y = [], []
    for k in B:
        z = np.load(TILES / f"{k}.npz")
        if "facts" in z: y = sure(z["facts"], z["free"]); q = np.nonzero(y >= 0)[0]; q = np.sort(r.permutation(q)[:300]); X.append(z["a"][q]); Y.append(y[q])
    X, Y = np.concatenate(X), torch.from_numpy(np.concatenate(Y)).float(); N = net(); o = torch.optim.AdamW(N.parameters(), 2e-3, weight_decay=1e-2); w = (Y == 0).sum() / (Y == 1).sum(); t = time.time(); n = 0; print(len(Y), "windows,", f"{float(Y.mean()):.0%} by a sidewalk", flush=True)
    while time.time() - t < seconds:
        q = torch.randint(len(Y), (128,)); x = ready(X[q.numpy()]); x = x.flip(2) if n % 2 else x; x = x * (1 + .3 * (torch.rand(128, 1, 1, 1) - .5)) + .15 * torch.randn(128, 3, 1, 1); y = Y[q] * .84 + .08; f = 1 - .75 * t_part(t, seconds)      # the labels are guesses, so none is taken for certain
        for g in o.param_groups: g["lr"] = 2e-3 * f
        l = torch.nn.functional.binary_cross_entropy_with_logits(N(x)[:, 0], y, pos_weight=w); o.zero_grad(); l.backward(); o.step(); n += 1
    N.eval()
    if out: torch.save(N.state_dict(), out)
    return N
def t_part(t, s): return min(1, (time.time() - t) / s)
def score(N, a):
    import torch
    with torch.no_grad(): return np.concatenate([N(ready(a[q:q + 512]))[:, 0].numpy() for q in range(0, len(a), 512)]) if len(a) else np.zeros(0)
def lean(f):
    """What the surroundings say, on the scale of the net's score: a sidewalk or an inlet of the kerb sort speaks for a kerb, a rural area, a shoulder on record or a ditch inlet against one."""
    return np.where(f[:, 0] < 4, 1., 0.) + np.choose(f[:, 1].astype(int), [-.9, .3, .6]) - 1.2 * (f[:, 2] > .9) + 2. * (f[:, 4] > 0) - .8 * (f[:, 5] > 0)
def along(ring, at, s, m, reach=30.):
    """Score at m places on a closed line from the windows within about 60 m along it."""
    u = (np.arange(m) + .5) * ring / m; d = np.abs(u[:, None] - at[None]); d = np.minimum(d, ring - d); w = np.exp(-.5 * (d / reach) ** 2) + 1e-9 / (1 + d); return (w @ s) / w.sum(1)
def runs(on, least):
    """Short gaps and short pieces on a closed line go to their neighbours."""
    for v in (False, True):
        if on.all() or not on.any(): return on
        z = int(np.nonzero(on != np.roll(on, 1))[0][0]); r = np.roll(on, -z); c = np.nonzero(np.diff(np.r_[-1, r, -1].astype(int)))[0]
        for a, b in zip(c, c[1:]):
            if r[a] == v and b - a < least: r[a:b] = not v
        on = np.roll(r, z)
    return on
def find(k, N, shift):
    i, j = map(int, k.split("_")); g = made(i, j); rings = [r for p in areas(g["road"]) for q in [shapely.geometry.polygon.orient(p)] for r in (q.exterior, *q.interiors)]; z = np.load(TILES / f"{k}.npz"); out, known, yes = [], 0., 0.; D = pickle.loads((FETCHED / f"{k}.pkl").read_bytes())
    if "facts" in z:
        s = score(N, z["a"]) - shift + lean(z["facts"])
        for n in np.unique(z["ring"]):
            q = z["ring"] == n; r = rings[n]; m = max(4, round(r.length / 4)); on = runs(along(r.length, z["at"][q], s[q], m) > 0, 8) if r.length > 60 else np.full(m, s[q].mean() > 0); known += r.length; yes += r.length * on.mean()
            if on.all(): out.append(np.array(r.coords)); continue
            c = np.nonzero(np.diff(np.r_[False, on, False].astype(int)))[0].reshape(-1, 2) * r.length / m; out += [np.array(shapely.ops.substring(r, a, b).coords) for a, b in c]
    # beyond the county and the District: along streets that OpenStreetMap gives a sidewalk or a kerb
    here = merge([shape(r) for c, r in D["mc"] if c == 1201] + [shape(r) for c, r in D.get("road", [])]).buffer(25); w = (i * C, j * C, i * C + C, j * C + C); far = [LineString(p).buffer(v / 2 + 4) for f, v, p in ways(w) if f & W.KERB and not f & (W.FOOT | W.TUNNEL)]
    if far: out += [np.array(q.coords) for q in shapely.get_parts(shapely.line_merge(g["road"].boundary.intersection(merge(far).difference(here)))) if q.geom_type == "LineString" and q.length > 3]
    (FETCHED / f"{k}.kerbs").write_bytes(pickle.dumps([p for p in out if len(p) > 1])); return known, yes
def check(N, H):
    s, t = [], np.array([q["kerb"] for q in H])
    for q in H: z = np.load(TILES / f"{q['block']}.npz"); w = [int(np.hypot(*(z["mid"] - p).T).argmin()) for p in q["at"]]; s.append(float((score(N, z["a"][w]) - SHIFT + lean(z["facts"][w])).mean()))
    s = np.array(s); print(f"{((s > 0) == t).sum()} of {len(t)} stretches right: {(s[t] > 0).sum()} of {t.sum()} with a kerb, {(s[~t] <= 0).sum()} of {(~t).sum()} without; a kerb scores above none in {(s[t][:, None] > s[~t][None]).mean():.1%} of the pairs")
def main(cmd, *a):
    TILES.mkdir(parents=True, exist_ok=True); (RAW / "aerial" / str(LEVEL)).mkdir(parents=True, exist_ok=True); t = time.time(); part = [q for q in a if "/" in q]; B = [k for k in blocks(a) if (MADE / f"{k}.pkl").exists()]; B = B[int(part[0][0]) - 1::int(part[0][2])] if part else B
    if cmd == "strips":
        n = 0
        for c, k in enumerate(B):
            n += strips(k)
            if len(B) < 30 or c % 50 == 49: print(c + 1, k, n, "windows", f"{time.time() - t:.0f}s", flush=True)
    elif cmd == "train": H = json.loads(CHECK.read_text()); held = {q["block"] for q in H}; check(train([k for k in B if k not in held], TILES / "net.pt", 100), H)
    elif cmd == "find":
        import torch
        N = net(); N.load_state_dict(torch.load(TILES / "net.pt")); N.eval(); q = [find(k, N, SHIFT) for k in B]; a, b = np.sum(q, 0); print(len(B), "blocks,", f"{a / 1e3:.0f} km of road edge, {b / a:.0%} with a kerb, {time.time() - t:.0f}s")
if __name__ == "__main__": main(*sys.argv[1:])
