"""Puts roads at their level in NVDB, the national road database, at the places of heights.json, where the terrain model is older than the road or has a hole in it.
Works on the published files: the ground, decks and houses of the cells (data/region/I_J.bin.gz), the car lines (roads.bin.gz) and the bus rides (trips.bin.gz).

  python3 nvdb.py PAGE NVDB.pkl           first: the heights
  python3 heights.py PAGE NVDB.pkl        prints what it would change
  python3 heights.py PAGE NVDB.pkl write  and writes it. Run it once on freshly made files: a second run leaves the roads within 30 cm, but makes the ground beside three of them again, by up to 2 m

Beside such a road the ground rises or falls to the old ground at the slope of a cutting or an embankment. Side roads near it follow NVDB too, back to their old level over the next metres.
Run it after cells.py (pack or anew), extras.py roads, buses.py trips and lanes.mjs write, which all start from the terrain model, and before crossings.py."""
import gzip, json, pickle, sys
from multiprocessing import get_context
from pathlib import Path
import numpy as np
from scipy import ndimage as ni
from scipy.spatial import Delaunay, cKDTree
C = 2000; VERGE = .6; CUT, FILL = 1.5, .67      # metres up and down for each metre away from the verge
REACH = 45.                                     # how far a cutting may reach
split = lambda a: np.frombuffer(np.ascontiguousarray(a).tobytes(), "u1").reshape(-1, a.dtype.itemsize).T.copy()
join = lambda a, t: a.T.copy().view(t).ravel()
def unpack(p):
    raw = gzip.decompress(p.read_bytes()); n = int.from_bytes(raw[:4], "little"); h = json.loads(raw[4:4 + n])
    return {k: np.frombuffer(raw, t, int(np.prod(s)), 4 + n + o).reshape(s) for k, (t, s, o) in h["arrays"].items()}, h["meta"]
def save(f, A, meta):
    h, blob = {}, b""
    for k, a in A.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    q = json.dumps(dict(arrays=h, meta=meta), separators=(",", ":")).encode(); q += b" " * (-(len(q) + 4) % 8); f.write_bytes(gzip.compress(np.uint32(len(q)).tobytes() + q + blob, 9, mtime=0))
length = lambda p: np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
def dense(p, step):
    s = length(p); u = np.linspace(0, s[-1], max(2, int(np.ceil(s[-1] / step)) + 1)); return u, np.column_stack([np.interp(u, s, p[:, c]) for c in range(p.shape[1])])
def heading(p): d = np.gradient(p[:, :2], axis=0); return d / np.maximum(np.hypot(*d.T), 1e-9)[:, None]
inbox = lambda b, q: (q[:, 0] > b[0]) & (q[:, 0] < b[2]) & (q[:, 1] > b[1]) & (q[:, 1] < b[3])
step = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))

def homes(A):
    """Middle and radius of every house of a cell, in 1/32 m."""
    V = join(A["hv"], "<i2").reshape(3, -1).T.astype(int); out = []; v = 0; sx = sy = 0
    for n in A["hn"][0].astype(int):
        q = V[v:v + n, :2].copy(); q[0] += [sx, sy]; q[0] = (q[0] + 32768) % 65536 - 32768; sx, sy = q[0]; q = np.cumsum(q, 0); m = (q.min(0) + q.max(0)) / 2; out.append([*m, np.hypot(*(q - m).T).max()]); v += n
    return np.array(out, float).reshape(-1, 3)
class Ground:
    """The published ground, triangulated as the page does it."""
    def __init__(self, D): self.D, self.c = D, {}
    def cell(self, ij):
        if ij not in self.c:
            f = self.D / ("%d_%d.bin.gz" % ij); self.c[ij] = None
            if f.exists():
                A, m = unpack(f); O = join(A["o"], "<i4").reshape(3, -1).T; at = np.r_[0, np.cumsum(A["on"].astype(int))]; O = np.vstack([np.cumsum(O[a:b], 0) for a, b in zip(at[:-1], at[1:])]); V = np.cumsum(join(A["v"], "<i2").reshape(3, -1).T.astype(int), 0) if A["v"].size else np.zeros((0, 3), int)
                P = np.vstack([O, V * [8, 8, 2]]) / 32 + [ij[0] * C + 1000, ij[1] * C + 1000, 480]; self.c[ij] = dict(A=A, m=m, O=O, on=A["on"].astype(int), ok=np.unpackbits(A["ok"])[:len(O)], V=V, P=P, T=Delaunay(P[:, :2]))
        return self.c[ij]
    def at(self, q):
        z = np.full(len(q), np.nan); k = np.floor(q / C).astype(int)
        for ij in map(tuple, np.unique(k, axis=0)):
            c = self.cell(ij)
            if c is None: continue
            i = np.nonzero((k == ij).all(1))[0]; t = c["T"].find_simplex(q[i], tol=1e-9); i, t = i[t >= 0], t[t >= 0]; X = c["T"].transform[t]; b = np.einsum("nij,nj->ni", X[:, :2], q[i] - X[:, 2]); z[i] = (np.c_[b, 1 - b.sum(1)] * c["P"][c["T"].simplices[t], 2]).sum(1)
        return z

class Nvdb:
    def __init__(self, R):
        P = []; self.R = R
        for k, r in enumerate(R): u, q = dense(r["p"], 1.); P.append(np.column_stack([q, heading(q), np.full(len(q), k), np.full(len(q), dict(L=1, U=2).get(r["medium"], 0))]))
        self.P = np.vstack(P); self.T = cKDTree(self.P[:, :2])
    def look(self, q, d, ref=None, reach=6., cos=.9):
        """Height, or NaN, of the road that runs along q in the direction d."""
        e, k = self.T.query(q, k=24, distance_upper_bound=reach); P = np.vstack([self.P, np.zeros(7)]); ok = np.isfinite(e) & (np.abs((P[k][:, :, 3:5] * d[:, None]).sum(2)) > cos) & (P[k][:, :, 6] < 2)
        if ref: good = np.array([r["ref"].startswith(ref) for r in self.R] + [False]); ok &= good[np.where(np.isfinite(e), P[k][:, :, 5], len(self.R)).astype(int)]
        e = np.where(ok, e, 1e9); b = e.argmin(1); r = np.arange(len(q)); return np.where(e[r, b] < 1e8, P[k[r, b], 2], np.nan)

def level(p, places, N, G):
    """New heights for a car line, bus ride or deck p (points every 2 m), and how much each point follows NVDB."""
    w = np.zeros(len(p)); n = np.full(len(p), np.nan); d = heading(p)
    for q in places:
        i = inbox(q["box"], p)
        if not i.any(): continue
        z = np.full(len(p), np.nan); z[i] = N.look(p[i, :2], d[i], q["ref"]); on = np.isfinite(z); on = ni.binary_closing(np.pad(on, 20), iterations=10)[20:-20]       # a gap of 40 m at most, at a roundabout or a joint
        for a, b in zip(*[np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]) == s) for s in (1, -1)]):
            k = np.arange(a, b); g = np.isfinite(z[k])
            if g.sum() < 8: continue
            v = np.interp(k, k[g], z[k][g]); v = ni.gaussian_filter1d(v, 4, mode="nearest")       # the corners of NVDB's profile
            r = np.minimum(k - a if a > 0 else 99, b - 1 - k if b < len(p) else 99) * 2 / 30; n[k], w[k] = v, step(r)
    return np.where(w > 0, p[:, 2] + w * (np.nan_to_num(n) - p[:, 2]), p[:, 2]), w

ONE = None
def call(ij): return ONE(ij)
def main():
    PAGE, R = Path(sys.argv[1]), pickle.load(open(sys.argv[2], "rb")); D = PAGE / "data/region"; write = "write" in sys.argv; J = json.loads((Path(__file__).parent / "heights.json").read_text()); PL = J["places"]
    R = [r for r in R if r["ref"][1:2] not in ("A", "P")]; G = Ground(D); N = Nvdb(R)          # A and P: roads being built or planned
    # ---- car lines
    A, meta = unpack(D / "roads.bin.gz"); Q = join(A["p"], "<i4").reshape(3, -1).T; at = np.r_[0, np.cumsum(A["n"].astype(int))]; out, on, mid, S = [], [], [], []; most = 0
    for k, (a, b) in enumerate(zip(at[:-1], at[1:])):
        p = np.cumsum(Q[a:b], 0) / [4, 4, 32]; m = A["o"][a:b].astype(float); s = length(p)
        if any(inbox(q["box"], p).any() or inbox(q["box"], dense(p, 20.)[1]).any() for q in PL):
            u, f = dense(p, 2.); z, w = level(f, PL, N, G)
            if (w > 0).any():
                e = np.abs(z - f[:, 2]).max(); most = max(most, e); S.append(dict(p=np.column_stack([f[:, :2], z]), w=w, half=max(A["w"][k], 60) / 20, pri=9, line=k, fresh=any("new" in q and inbox(q["box"], f).any() for q in PL))); print(f"line {k}: {(w > 0).sum() * 2} m follow NVDB, moved by {e:.1f} m at most; steepest 10 m before {np.abs(f[5:, 2] - f[:-5, 2]).max() * 10:.0f}%, after {np.abs(z[5:] - z[:-5]).max() * 10:.0f}%")
                keep = {i: np.interp(s[i], u, z) for i in range(len(s))}; t = list(s)          # more points where the new profile bends
                while True:
                    zz = np.interp(u, t, np.interp(t, u, z)); d = np.abs(zz - z); d[np.abs(u[:, None] - np.array(t)).min(1) < 8] = 0; i = d.argmax()
                    if d[i] < .06: break
                    t = sorted(t + [u[i]])
                p = np.column_stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1]), np.interp(t, u, z)]); m = np.interp(t, s, m)
        out.append(np.round(p * [4, 4, 32]).astype("<i4")); on.append(len(p)); mid.append(np.round(m).astype("u1"))
    # ---- side roads, foot and cycle ways that NVDB has near a corrected road
    M = np.vstack([np.column_stack([s["p"], np.full(len(s["p"]), s["fresh"])])[s["w"] > .02] for s in S]); by = np.abs(M[:, 2] - G.at(M[:, :2])); TM = cKDTree(M[:, :2]); k = np.nan_to_num(by) > .3; act, by, fresh = cKDTree(M[k, :2]), by[k], M[k, 3] > .5; side = 0
    for r in R:
        if r["medium"] in ("L", "U"): continue
        u, f = dense(r["p"], 2.); d, j = act.query(f[:, :2], distance_upper_bound=180); j = np.minimum(j, len(by) - 1)
        if not (d < 60).any(): continue
        # the farther the road was moved, the farther a side road goes along with it; where the road is newer than the survey, side roads may be too
        o = G.at(f[:, :2]); e, i = TM.query(f[:, :2]); same = e < (2.2 if r.get("foot") else 5); off = np.abs(f[:, 2] - o); w = np.where(np.isfinite(d), step((1.5 * by[j] + 20 - d) / 20), 0)
        if len(w) > 2: w = np.maximum(w, ni.gaussian_filter1d(step((np.nan_to_num(off) - 1.5) / 1.5) * (d < 170) * fresh[j], 5))
        w = np.where(same & (np.abs(M[i, 2] - f[:, 2]) < 2), 0, w); ok = np.isfinite(o) & ~same & (off < 20); g = np.abs(f[5:, 2] - f[:-5, 2]).max() / 10 if len(f) > 5 else 0
        if g > .35: continue        # heights that no road has
        for a, b in zip(*[np.flatnonzero(np.diff(np.r_[0, ok.astype(int), 0]) == s) for s in (1, -1)]):
            if b - a > 1 and (w[a:b] > .02).any(): S.append(dict(p=np.column_stack([f[a:b, :2], o[a:b] + w[a:b] * (f[a:b, 2] - o[a:b])]), w=w[a:b], half=1.3 if r.get("foot") else dict(E=4, R=4, F=3, K=2.5).get(r["ref"][:1], 1.8), pri=1 if r.get("foot") else 5 if r["ref"][:1] in "ERF" else 4 if r["ref"][:1] == "K" else 2)); side += int((w[a:b] > .02).sum()) * 2
    print(f"{side} m of side roads and paths follow")
    # a car line on a bridge is no ground
    MB = [np.array(b["p"], float) for c in list(G.c.values()) if c for b in c["m"]["bridges"] if len(b["p"]) > 1]; X = [dense(q, 1.)[1] for q in MB if length(q)[-1] > 3]; X = np.vstack([np.column_stack([q[1:-1, :2], heading(q)[1:-1]]) for q in X]); TX = cKDTree(X[:, :2])
    def over(p): d, i = TX.query(p[:, :2]); return (d < 3) & (np.abs((heading(p) * X[i, 2:4]).sum(1)) > .85)
    LB = N.P[N.P[:, 6] == 1]; TB = cKDTree(LB[:, :2])
    for s in S:
        d, i = TB.query(s["p"][:, :2]); s["ground"] = ~over(s["p"]) & ~((d < 4) & (np.abs((heading(s["p"]) * LB[i, 3:5]).sum(1)) > .85) & (np.abs(LB[i, 2] - s["p"][:, 2]) < 1.5))
    T = []
    for s in sorted(S, key=lambda s: s["pri"]):
        for a, b in zip(*[np.flatnonzero(np.diff(np.r_[0, s["ground"].astype(int), 0]) == v) for v in (1, -1)]):
            if b - a < 2: continue
            u, f = dense(np.column_stack([s["p"][a:b], s["w"][a:b]]), 1.); o = G.at(f[:, :2]); f, o = f[np.isfinite(o)], o[np.isfinite(o)]
            if len(f) > 1: T.append(dict(p=f[:, :3], w=f[:, 3], old=o, a=step(np.abs(f[:, 2] - o) / .5), lo=f[:, :2].min(0) - REACH, hi=f[:, :2].max(0) + REACH, half=s["half"], pri=s["pri"], t=cKDTree(f[:, :2]), h=heading(f)))
    H = []
    for ij, c in G.c.items():
        if c and "hv" in c["A"]: H.append(np.column_stack([homes(c["A"]) / [32, 32, 32] + [ij[0] * C + 1000, ij[1] * C + 1000, 0]]))
    H = np.vstack(H); TH = cKDTree(H[:, :2])
    def ground(q, was=None):
        """New height at the places q; whether they lie on a road."""
        was = G.at(q) if was is None else was; z = was.copy(); road = np.full(len(q), -1); rz = np.zeros(len(q)); rd = np.full(len(q), 1e9)
        lo, hi = (q.min(0), q.max(0)) if len(q) else (np.zeros(2), np.zeros(2))
        for s in T:
            if (s["hi"] < lo).any() or (s["lo"] > hi).any(): continue
            d, i = s["t"].query(q, distance_upper_bound=REACH); k = np.nonzero(np.isfinite(d))[0]
            if not len(k): continue
            # a hillside that was steep already stays: beside a road the ground moves hardly more than the road did
            d, i = d[k], i[k]; e = np.maximum(d - s["half"] - VERGE, 0); y = s["p"][i, 2]; m = 1.3 * np.abs(y - s["old"][i]) + 1; z[k] += s["a"][i] * np.clip(np.clip(z[k], y - e * FILL, y + e * CUT) - z[k], -m, m); c = (d < s["half"] + VERGE + .02) & (s["w"][i] > .02) & ((s["pri"] > road[k]) | (d < rd[k])); road[k[c]] = s["pri"]; rz[k[c]] = y[c]; rd[k[c]] = d[c]
        if len(q): d, i = TH.query(q, k=4); z = was + (z - was) * step((d - H[i, 2] - .5) / 3).min(1)
        return np.where(road >= 0, rz, z), road >= 0
    def inner(q, me, more=-.3):       # on a road other than `me`, or closer to it than `more`
        out = np.zeros(len(q), bool)
        for s in T:
            if s is not me and not (s["hi"] < q.min(0)).any() and not (s["lo"] > q.max(0)).any(): d, i = s["t"].query(q, distance_upper_bound=9); out |= (d < s["half"] + VERGE + more) & (np.r_[s["w"], 0][i] > .02)
        return out
    # ---- the ground of the cells
    allp = np.vstack([s["p"][s["w"] > .02] for s in T]); near = cKDTree(allp[:, :2]); cells = sorted({(int(x), int(y)) for v in ((-REACH, -REACH), (REACH, -REACH), (-REACH, REACH), (REACH, REACH), (0, 0)) for x, y in np.unique(np.floor((allp[:, :2] + v) / C), axis=0)}); done = []
    def one(ij):
        c = G.cell(ij); say = []
        if c is None: return None
        o = np.array([ij[0] * C + 1000, ij[1] * C + 1000]); P, no = c["P"], len(c["O"]); z, _ = ground(P[:, :2], P[:, 2]); far = near.query(P[:, :2], distance_upper_bound=REACH + 1)[0] > REACH; z[far] = P[far, 2]; moved = np.abs(z - P[:, 2]) > .04
        # places for new vertices: along the middle and both edges of the road, and on the slopes beside it as far as they are new
        W = []
        for s in T:
            i = np.arange(0, len(s["p"]), 3 if s["pri"] == 9 else 4); i = i[s["w"][i] > .02]; i = i[(np.abs(s["p"][i, :2] - o) < C / 2 + REACH).all(1)]
            if not len(i): continue
            n = np.column_stack([-s["h"][i, 1], s["h"][i, 0]]); x = s["p"][i, :2]; E = s["half"] + VERGE; W.append(np.column_stack([x, np.full(len(x), 50 + s["pri"])]))
            for g in (1, -1):
                q = x + n * (E - .2) * g; W.append(np.column_stack([q, np.where(inner(q, s), 30 + s["pri"], s["pri"] * 100 + 50)])); was = np.ones(len(x), bool)
                for r, e in enumerate((2, 5, 9, 14, 21, 30, 40) if s["pri"] > 1 else (2, 6, 14)): q = x + n * (E + e) * g; v = G.at(q); f = np.isfinite(v); v2, on_ = ground(q[f], v[f]); on_ |= inner(q[f], s, 1.4); ch = np.zeros(len(x), bool); ch[f] = (np.abs(v2 - v[f]) > .08) & ~on_; put = f & (ch | was); put[f] &= ~on_; put[(1 if r < 2 else 0)::2] &= r < 1; W.append(np.column_stack([q[put], np.full(put.sum(), 40 - r)])); was = ch
        if not W and not moved.any(): return None
        W = np.vstack(W) if W else np.zeros((0, 3)); W = W[(np.abs(W[:, :2] - o) < C / 2 - .6).all(1)]; q = np.round((W[:, :2] - o) * 4) / 4 + o; W = np.column_stack([q, W[:, 2]]); W = W[np.isfinite(G.at(W[:, :2]))]; W = W[np.argsort(-W[:, 2], kind="stable")]
        dead = np.zeros(len(W), bool)
        for i, j in sorted(cKDTree(W[:, :2]).query_pairs(1.3)): dead[j] |= not dead[i]
        W = W[~dead]; coast = P[:no][c["ok"] == 1]; W = W[cKDTree(P[:no, :2]).query(W[:, :2])[0] > .7]; nz, _ = ground(W[:, :2])
        # old vertices on a road or close to a new one go
        iv = np.arange(no, len(P)); onr = inner(P[iv, :2], None, 1.4) & ~far[iv]; close = cKDTree(W[:, :2]).query(P[iv, :2])[0] < 1.6 if len(W) else np.zeros(len(iv), bool); keep = iv[~(onr | close)]
        # the border: shared with the next cell, so both get the same points from the same rule
        O, ok, on_, cut = [], [], [], np.r_[0, np.cumsum(c["on"])]; flat = c["O"].astype(float); more = 0
        for a, b in zip(cut[:-1], cut[1:]):
            ring = []
            for k in range(a, b):
                p, r = c["O"][k], c["O"][a + (k + 1 - a) % (b - a)]; zp = round((z[k] - 480) * 32) if not c["ok"][k] and moved[k] else int(p[2]); ring.append((int(p[0]), int(p[1]), zp, int(c["ok"][k])))
                ax = 0 if p[0] == r[0] and abs(p[0]) == 32000 else 1 if p[1] == r[1] and abs(p[1]) == 32000 else None
                if ax is None or c["ok"][k]: continue
                lo, hi = sorted((p[1 - ax], r[1 - ax])); t = np.arange(lo // 128 + 1, (hi - 1) // 128 + 1) * 128; t = t[(t - lo > 40) & (hi - t > 40)]
                if not len(t): continue
                w = np.zeros((len(t), 2)); w[:, ax] = p[ax]; w[:, 1 - ax] = t; w = w / 32 + o; v = P[k, 2] + (P[a + (k + 1 - a) % (b - a), 2] - P[k, 2]) * (t - p[1 - ax]) / (r[1 - ax] - p[1 - ax]); nw, _ = ground(w, v); f = np.abs(nw - v) > .08
                f &= near.query(w, distance_upper_bound=REACH)[0] < REACH; f = f | np.r_[f[1:], False] | np.r_[False, f[:-1]]; t, nw = t[f], nw[f]; order = np.argsort(t if r[1 - ax] > p[1 - ax] else -t)
                for i in order: e = [0, 0, round((nw[i] - 480) * 32), 0]; e[ax] = int(p[ax]); e[1 - ax] = int(t[i]); ring.append(tuple(e)); more += 1
            O += ring; on_.append(len(ring))
        O = np.array(O); V = np.vstack([c["V"][keep - no] * 1, np.column_stack([np.round((W[:, :2] - o) * 4), np.round((nz - 480) * 16)])]).astype(int); V[:len(keep), 2] = np.where(moved[keep], np.round((z[keep] - 480) * 16), V[:len(keep), 2]); order = np.argsort(np.r_[keep.astype(float), iv[0] + cKDTree(P[iv, :2]).query(W[:, :2])[1] + .5] if len(W) else keep, kind="stable"); V = V[order]
        B = dict(c["A"]); B["o"] = split(np.vstack([np.diff(O[a:b, :3], axis=0, prepend=[[0, 0, 0]]) for a, b in zip(np.r_[0, np.cumsum(on_)[:-1]], np.cumsum(on_))]).astype("<i4").T.copy()); B["on"] = np.array(on_).astype("<u2"); B["ok"] = np.packbits(O[:, 3].astype(bool)); B["v"] = split(np.diff(V, axis=0, prepend=[[0, 0, 0]]).astype("<i2").T.copy()); m = c["m"]
        # decks: the level of NVDB where it has a road along them, and the ground beneath
        dk = 0
        for b in m["bridges"]:
            p = np.array(b["p"], float)
            if near.query(p[:, :2])[0].min() > REACH: continue
            u, f = dense(p, 2.); d = heading(f); n = N.look(f[:, :2], d, None, 5., .85); g = np.isfinite(n)
            if g.sum() > .6 * len(g) and any(inbox(q["box"], p).any() for q in PL):
                n = np.interp(u, u[g], n[g]); s = length(p); new = np.interp(s, u, n)
                if np.abs(new - p[:, 2]).max() > .35: say.append(f"  deck {b['k']} at {p[:, :2].mean(0).round()}: {p[[0, -1], 2]} -> {new[[0, -1]].round(2)}"); dk += 1; p[:, 2] = new; b["p"] = p.round(2).tolist()
            v = G.at(p[:, :2]); f = np.isfinite(v)
            if f.any(): gz = np.array(b["g"], float); y, _ = ground(p[f, :2], v[f]); ch = np.abs(y - v[f]) > .1; gz[np.nonzero(f)[0][ch]] = y[ch]; b["g"] = gz.round(1).tolist(); p[f, 2] = np.where(ch, np.maximum(p[f, 2], y + .02), p[f, 2]); b["p"] = p.round(2).tolist()
        for q in J["decks"]:
            for r in R:
                if r["medium"] == "L" and r["ref"].startswith(q["ref"]) and inbox(q["box"], r["p"]).all() and tuple(np.floor(r["p"][:, :2].mean(0) / C).astype(int)) == ij and not any(np.hypot(*(np.array(b["p"])[:, :2].mean(0) - r["p"][:, :2].mean(0))) < 15 for b in m["bridges"]): u, f = dense(r["p"], 5.); y, _ = ground(f[:, :2]); m["bridges"].append(dict(w=q["w"], k=q["k"], p=f.round(2).tolist(), g=np.nan_to_num(y).round(1).tolist())); say.append(f"  new deck {r['ref']} {f[[0, -1]].round(1).tolist()} ground {y.round(1).tolist()}")
        say.append(f"cell {ij}: {int(moved.sum())} vertices moved by {np.abs(z - P[:, 2]).max():.1f} m at most, {len(W)} new, {len(iv) - len(keep)} gone, {more} on the border, {dk} decks")
        return ij, B, m, (np.vstack([O[:, :3], V * [8, 8, 2]]) / 32 + [*o, 480]), say
    global ONE; ONE = one
    with get_context("fork").Pool(4) as pool: done = [r for r in pool.map(call, cells, chunksize=1) if r]
    for r in done: print(*r[4], sep="\n")
    # ---- bus rides
    E, em = unpack(D / "trips.bin.gz"); q = join(E["p"], "<i4").reshape(3, -1).T; bt = np.r_[0, np.cumsum(E["n"])]; bus = []; X = np.vstack([s["p"][s["w"] > .02] for s in S if s["pri"] == 9]); XW = cKDTree(X[:, :2])
    for a, b, t in zip(bt[:-1], bt[1:], em["trips"]):
        p = np.cumsum(q[a:b], 0); x = p[:, :2] / 8; d, i = XW.query(x, distance_upper_bound=5.); k = np.isfinite(d); v = np.where(k, X[np.minimum(i, len(X) - 1), 2], 0); new = p.copy(); new[k, 2] = np.round(v[k] * 20); print(t["id"], int(k.sum()), "of", len(p), "points on corrected roads, moved by", np.abs(new[:, 2] - p[:, 2]).max() / 20, "m at most"); bus.append(np.diff(new, axis=0, prepend=[[0, 0, 0]]))
    pickle.dump(dict(S=S, new={r[0]: r[3] for r in done}), open(Path(sys.argv[2]).with_name("heights_out.pkl"), "wb"))
    if not write: return print("nothing written")
    for ij, B, m, *_ in done: save(D / ("%d_%d.bin.gz" % ij), B, m)
    A = dict(A); A["p"] = split(np.vstack([np.diff(p, axis=0, prepend=[[0, 0, 0]]) for p in out]).astype("<i4").T.copy()); A["n"] = np.array(on).astype(A["n"].dtype); A["o"] = np.concatenate(mid); save(D / "roads.bin.gz", A, meta)
    E = dict(E); E["p"] = split(np.vstack(bus).astype("<i4").T.copy()); save(D / "trips.bin.gz", E, em); print("written", len(done), "cells, roads.bin.gz and trips.bin.gz")
if __name__ == "__main__": main()
