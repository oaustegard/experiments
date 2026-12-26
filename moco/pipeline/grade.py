"""Levels the roads: one smooth height profile for the whole network of roads and cycleways, flat across each of them. Needs mapdata.py and rasters.py dom.

  python3 grade.py          work/grade.npz: points every metre along every carriageway, with height, half width and rank; work/grade/I_J.npz, the part each block needs

cells.py cuts these levels into the ground and puts mesh vertices along both edges of every road, and keeps trees and lamps off them. extras.py drives the
cars at the same heights, so that wheels and road meet."""
import pickle, sys, time
import numpy as np, shapely
from scipy import sparse
from scipy.spatial import cKDTree
from shapely.geometry import LineString
from concurrent.futures import ThreadPoolExecutor
from common import *
import region
from mapdata import width

STEP, TURNS = 4., 10        # metres between the points that are smoothed, and how often: a bell curve about 9 m wide
VERGE = .6                  # level ground beside the carriageway
ORDER = ("motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "unclassified", "residential", "living_street", "road", "cycleway")
rank = lambda h: len(ORDER) - ORDER.index(h) if h in ORDER else 1

def build():
    import cells, grid
    t0 = time.time(); R = [(t, np.asarray(c, float)[:, :2]) for t, c in pickle.load(open(WORK / "roads.pkl", "rb")) if t["highway"] in ORDER and t.get("footway") != "sidewalk"]
    # shared corners of the map's lines are the junctions; every line is cut there
    key = lambda c: np.round(c * 50).astype("i8"); use = {}
    for _, c in R:
        for k, q in enumerate(map(tuple, key(c))): use[q] = use.get(q, 0) + (2 if k in (0, len(c) - 1) else 1)
    N, X, piece, way, br, E = {}, [], [], [], [], []
    def node(p, w):
        k = tuple(key(p))
        if k not in N: N[k] = len(X); X.append(p)
        return N[k]
    for w, (t, c) in enumerate(R):
        cut = [k for k, q in enumerate(map(tuple, key(c))) if use[q] > 1]
        for a, b in zip(cut[:-1], cut[1:]):
            l = LineString(c[a:b + 1]); n = max(1, int(np.ceil(l.length / STEP)))
            if l.length < .05: continue
            ids = [node(c[a], w)]
            for q in shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(1, n) * l.length / n)): ids.append(len(X)); X.append(q)
            ids.append(node(c[b], w)); piece.append(np.array(ids)); way.append(w); E += list(zip(ids[:-1], ids[1:]))
    X = np.array(X); n = len(X); way = np.array(way); print(len(R), "roads", len(piece), "pieces", n, "points", f"{time.time() - t0:.0f}s", flush=True)
    wid, rk, deck = np.zeros(n), np.zeros(n, int), np.zeros(n, bool); isb = np.array([bool(t.get("bridge") not in (None, "no")) for t, _ in R])
    nx = np.zeros((n, 2))
    for p, w in zip(piece, way):
        t = R[w][0]; q = rank(t["highway"]); d = np.gradient(X[p], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; nx[p] = np.column_stack([-d[:, 1], d[:, 0]]); up = q > rk[p]; wid[p] = np.where(up | ((q == rk[p]) & (width(t) > wid[p])), width(t), wid[p]); rk[p] = np.maximum(rk[p], q)
        if isb[w]: deck[p[1:-1]] = True
    # the survey across the middle of the road; on a bridge the deck
    z0 = np.full(n, np.nan); cell = np.floor(X / C).astype(int); o = np.array([-.3, -.15, 0, .15, .3]); key = cell[:, 0] * 1000 + cell[:, 1]; by = np.argsort(key, kind="stable"); u, first = np.unique(key[by], return_index=True)
    def survey(k):
        i, j = cell[k[0]]
        if not (RAW / f"dtm_{i}_{j}.npy").exists(): return
        W = (i * C - 8, j * C - 8, i * C + C + 8, j * C + C + 8); D = grid.Grid(cells.fill(cells.raw("dtm", W)), W, 1); z0[k] = np.median([D.at(*(X[k] + nx[k] * (wid[k] * f)[:, None]).T) for f in o], axis=0)
    with ThreadPoolExecutor(4) as ex: list(ex.map(survey, np.split(by, first[1:])))
    pin = np.zeros(n, bool); decks = {}
    for p, w in zip(piece, way):
        if isb[w]: decks.setdefault(w, []).append(p)
    for w, P in decks.items():
        c = R[w][1]; q = cells.span(c, width(R[w][0]), "meet" in R[w][0], R[w][0]["highway"]); s = LineString(q[:, :2])
        for p in P: z0[p] = np.interp(shapely.line_locate_point(s, shapely.points(X[p])), np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))], q[:, 2]); pin[p] = True
    ok = np.isfinite(z0); z0[~ok] = 0; E = np.array(E); f = ok[E].all(1); E = E[f]; A = sparse.coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n)).tocsr(); A.data[:] = 1; deg = np.asarray(A.sum(1)).ravel()
    # the survey counts some bridges as ground, so a road below one climbs it: a sudden rise within 60 m that ends as suddenly is taken off
    a, b = E.T; lo = np.where(pin, 1e9, z0); far = np.abs(z0[a] - z0[b]) > .4 * np.hypot(*(X[a] - X[b]).T); far &= ~pin[a] & ~pin[b]; wall = np.zeros(n, bool); wall[a[far]] = wall[b[far]] = True
    def spread(v, f):
        for _ in range(8): w = v.copy(); f.at(w, a, v[b]); f.at(w, b, v[a]); v = w
        return v
    low = spread(lo, np.minimum); low = np.where(low > 1e8, -1e9, low); low = spread(low, np.maximum); under = ok & ~pin & (low > -1e8) & (z0 - low > 3) & spread(wall.astype(float), np.maximum).astype(bool)
    for p, w in zip(piece, way):
        if not R[w][0].get("under") or not ok[p].all(): continue
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(X[p], axis=0).T))]; v = np.interp(s, s[[0, -1]], np.where(under[p], low[p], z0[p])[[0, -1]]); k = z0[p] - v > 2; under[p[k]] = True; low[p] = v; z0[p[~k]] = v[~k]
    np.save(WORK / "under.npy", np.column_stack([X, z0, low])[under]); print("points below a bridge that the survey counts as ground", under.sum(), flush=True); z0[under] = low[under]
    def smooth(z, hold):
        z = z.copy(); h = z[hold]
        for _ in range(TURNS): z = np.where(deg > 0, (z + A @ z / np.maximum(deg, 1)) / 2, z); z[hold] = h
        return z
    z = smooth(z0, pin); print("smoothed", f"{time.time() - t0:.0f}s", flush=True)
    # where a small road runs onto a bigger one it takes the level of that one; the biggest go first
    hold = pin.copy()
    for q in sorted(set(rk), reverse=True)[1:]:
        big = np.nonzero((rk > q) & ~deck & ok)[0]; me = np.nonzero((rk == q) & ~hold & ok)[0]
        if not len(big) or not len(me): continue
        d, i = cKDTree(X[big]).query(X[me], k=1); e = big[i]; k = (d < wid[e] / 2 + 1) & (np.abs(z0[me] - z[e]) < 2.5); hold[me[k]] = True; z0[me[k]] = z[e[k]]; keep = rk > q; v = z0.copy(); v[keep] = z[keep]; z = np.where(keep, z, smooth(v, hold | keep))
    # points every metre
    P, K = [], []
    for k, (p, w) in enumerate(zip(piece, way)):
        if not ok[p].all(): continue
        c = X[p]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; u = np.linspace(0, s[-1], max(2, int(s[-1]) + 1)); t = R[w][0]; P.append(np.column_stack([np.interp(u, s, c[:, 0]), np.interp(u, s, c[:, 1]), np.interp(u, s, z[p]), np.full(len(u), width(t) / 2), np.full(len(u), rank(t["highway"])), np.full(len(u), isb[w]), np.full(len(u), k)])); K.append(len(u))
    P = np.vstack(P); np.savez(WORK / "grade.npz", p=P.astype("f4"), n=np.array(K)); share(P.astype("f4"), np.array(K)); g = P[:, 5] < .5
    print(f"{len(P) / 1e3:.0f} km, moved from the survey by {np.percentile(np.abs(z - z0)[ok & ~hold], [50, 95, 99.5]).round(2)} m (half, 95%, 99.5%)", f"{time.time() - t0:.0f}s")

def share(P, K):
    """The whole pieces that come within 140 m of each block."""
    (WORK / "grade").mkdir(exist_ok=True); at = np.r_[0, np.cumsum(K)]; who = np.repeat(np.arange(len(K)), K); near = {}
    for dx in (-140, 0, 140):
        for dy in (-140, 0, 140): q = np.unique(np.column_stack([np.floor((P[:, 0] + dx) / C), np.floor((P[:, 1] + dy) / C), who]).astype(int), axis=0); [near.setdefault((i, j), set()).add(k) for i, j, k in q.tolist()]
    for i, j in region.candidates(): k = sorted(near.get((i, j), ())); np.savez(WORK / "grade" / f"{i}_{j}.npz", p=np.vstack([P[at[a]:at[a + 1]] for a in k]) if k else np.zeros((0, 7), "f4"), n=K[k] if k else np.zeros(0, int))

class Roads:
    """The levelled network, asked by place."""
    def __init__(self, name="grade.npz"):
        d = np.load(WORK / name); self.p = np.asarray(d["p"], "f8"); self.at = np.cumsum(np.r_[0, d["n"]]); self.look()
    def look(self):
        self.g = np.nonzero(self.p[:, 5] < .5)[0]; self.b = np.nonzero(self.p[:, 5] > .5)[0]; self.t = cKDTree(self.p[self.g, :2]); self.tb = cKDTree(self.p[self.b, :2])
        # beside the end of a bridge a road is level only abreast of its own points, so that it does not reach over the road below
        self.dir = np.gradient(self.p[:, :2], axis=0) if len(self.p) > 1 else np.zeros((len(self.p), 2)); a, b = self.at[:-1], self.at[1:] - 1; self.dir[a] = self.p[np.minimum(a + 1, b), :2] - self.p[a, :2]; self.dir[b] = self.p[b, :2] - self.p[np.maximum(b - 1, a), :2]
        self.dir /= np.maximum(np.hypot(*self.dir.T), 1e-6)[:, None]; e = self.p[np.r_[a, b][self.p[np.r_[a, b], 5] > .5], :2] if len(self.p) else np.zeros((0, 2)); self.end = cKDTree(e).query(self.p[:, :2])[0] < 30 if len(e) else np.zeros(len(self.p), bool)
    def beside(self, q, decks=False, reach=14.):
        """Metres from the nearest edge of a carriageway, negative on it."""
        out = np.full(len(q), reach)
        for t, i in ((self.t, self.g), (self.tb, self.b))[: 2 if decks else 1]:
            if not len(i): continue
            d, k = t.query(q, k=10, distance_upper_bound=reach); w = np.r_[self.p[i, 3], 0.]; out = np.minimum(out, np.where(np.isfinite(d), d - w[k], reach).min(1))
        return out
    def level(self, q, more=VERGE):
        """Height of the road at each place, of the biggest where several meet; NaN beside the roads."""
        if not len(self.g): return np.full(len(q), np.nan)
        d, k = self.t.query(q, k=10, distance_upper_bound=12.); P = np.vstack([self.p[self.g], np.zeros((1, 7))]); on = np.isfinite(d) & (d < P[k, 3] + more); g = np.r_[self.g, 0][k]; along = np.abs(((q[:, None] - self.p[g, :2]) * self.dir[g]).sum(2)); on &= ~self.end[g] | (along < 1.2); s = np.where(on, P[k, 4] * 100 - d, -1e9); b = s.argmax(1); r = np.arange(len(q)); return np.where(on.any(1), P[k[r, b], 2], np.nan)
    def deck(self, q, reach=2.):
        """Height of the bridge deck whose middle line passes within `reach` of each place, else NaN."""
        if not len(self.b): return np.full(len(q), np.nan)
        d, k = self.tb.query(q, distance_upper_bound=reach); return np.where(np.isfinite(d), self.p[self.b[np.minimum(k, len(self.b) - 1)], 2], np.nan)
    def pieces(self, w):
        """Pieces on the ground that come near the window w."""
        x, y = self.p[:, 0], self.p[:, 1]
        if not len(x): return []
        k = np.unique(np.searchsorted(self.at, np.nonzero((x > w[0]) & (x < w[2]) & (y > w[1]) & (y < w[3]))[0], side="right") - 1); return [self.p[self.at[i]:self.at[i + 1]] for i in k if self.p[self.at[i], 5] < .5]
def settle():
    """After a change to cells.grounded: puts only the decks that it lowers, and the road that climbed to them, on the new height, and leaves every other metre of the network alone. Prints the blocks to build again."""
    import cells, grid
    d = np.load(WORK / "grade.npz"); P = d["p"].astype("f8"); K = d["n"]; Z = P[:, 2].copy(); who = np.repeat(np.arange(len(K)), K); tree = cKDTree(P[:, :2]); br = P[:, 5] > .5; n = 0
    for t, c in pickle.load(open(WORK / "roads.pkl", "rb")):
        if t["highway"] not in ORDER or t.get("bridge") in (None, "no") or t.get("footway") == "sidewalk" or "meet" in t: continue
        c = np.asarray(c, float)[:, :2]; m = c.mean(0)
        if not (RAW / f"dtm_{int(m[0] // C)}_{int(m[1] // C)}.npy").exists(): continue
        a = cells.span(c, width(t)); b = cells.span(c, width(t), kind=t["highway"])
        if np.abs(a[:, 2] - b[:, 2]).max() < .5: continue
        n += 1; l = LineString(b[:, :2]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(b[:, :2], axis=0).T))]; near = np.array(tree.query_ball_point(m, l.length / 2 + 160)); dist = shapely.distance(l, shapely.points(P[near, :2])); at = shapely.line_locate_point(l, shapely.points(P[near, :2]))
        k = br[near] & (dist < .6); Z[near[k]] = np.interp(at[k], s, b[:, 2]); top = max(a[:, 2].max(), 0)
        # the road on both sides: where it stands above the survey, back to the survey, smoothed over 21 m along the road
        g = near[~br[near] & (dist < 150)]; W = (int(P[g, 0].min()) - 12, int(P[g, 1].min()) - 12, int(P[g, 0].max()) + 13, int(P[g, 1].max()) + 13) if len(g) else None
        if W is None: continue
        T = grid.Grid(cells.fill(cells.raw("dtm", W)), W, 1)
        for w in np.unique(who[g]):
            q = np.sort(g[who[g] == w]); e = T.at(P[q, 0], P[q, 1]); up = Z[q] - e > .7
            if not up.any(): continue
            e = np.convolve(np.pad(e, 10, mode="edge"), np.ones(21) / 21, "valid"); Z[q] = np.where(up, np.minimum(Z[q], e), Z[q])
    ch = np.abs(Z - P[:, 2]) > .05; P[:, 2] = Z; np.savez(WORK / "grade.npz", p=P.astype("f4"), n=K); share(P.astype("f4"), K); q = P[ch, :2]; print(n, "decks,", int(ch.sum()), "metres of road", file=sys.stderr)
    print(*sorted({f"{int((x + dx) // C)},{int((y + dy) // C)}" for x, y in q for dx in (-25, 25) for dy in (-25, 25)}))
if __name__ == "__main__": settle() if "settle" in sys.argv else build()
