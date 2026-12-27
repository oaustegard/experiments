"""Sotra Bridge and Askøy Bridge, the two suspension bridges in the west. Their far ends lie on the coarse land outside the squares, so no square draws them; js/crossings.js does, from anywhere.

  python3 crossings.py PAGE NVDB.pkl [write]        after heights.py; a second run moves the car lines by a few centimetres

The levels of the decks come from the 1 m surface model of Kartverket. NVDB has a step of 10 m in the middle of Askøy Bridge, and is up to 4 m too high beside the eastern tower of Sotra Bridge.
Towers, cables and anchors were read off the same model by hand and are listed in BRIDGES. How far apart the columns of the approaches stand is a guess, and so are the lamp posts.
Writes data/region/crossings.json, puts the car lines of roads.bin.gz on the decks, leads those of Askøy Bridge on to where the road meets the coarse hillside, and takes the first metres of Askøy Bridge out of the square that had them, with the trees that were its tower and cables."""
import pickle, sys
import numpy as np
from scipy import ndimage as ni, sparse as sp
from scipy.sparse.linalg import spsolve
import fetch
from heights import *

# lines: the car lines, by a point on the bridge. from, to: where the deck starts and ends. offsets are metres to the left of the middle of the road, going from the first landing to the second.
BRIDGES = [
    dict(name="Sotrabrua", since=1971, box=(-9300, -2300, -7900, -1950), edge=[-4.7, 4.7], start=[-7999, -2174.5], towers=[[[-8463.2, -2050.9], [-8464.2, -2063.4]], [[-8928.8, -2020.7], [-8929.7, -2033.3]]], top=102.6, low=57.2, side=[180, 150], spread=0.1),
    dict(name="Askøybrua", since=1992, box=(-6250, -300, -5550, 1150), edge=[-9.6, 5.6], path=-6.7, towers=[[[-5662.3, -67.2], [-5647.4, -60.2]], [[-5951.6, 733.4], [-5937.0, 740.0]]], top=151.8, low=70.8, spread=2.6,
         anchors=[[[-5617, -191, 78.2], [-5602, -190, 76.6]], [[-6012.4, 899, 51.6], [-5996.8, 905, 51.6]]])]
ON = [-6088.6, 1138.3]           # on along the road to Askøy, until the coarse hillside is as high as the road

def survey(b, svc):
    f = Path(sys.argv[2]).with_suffix(".d") / f"{b['name']}_{svc}.npy"          # kept beside the answers of NVDB
    if f.exists(): return np.load(f)
    x0, y0, x1, y1 = b["box"]; A = np.full((y1 - y0, x1 - x0), np.nan, "f4")
    for x in range(x0, x1, 500):
        for y in range(y0, y1, 500): w, h = min(500, x1 - x), min(500, y1 - y); A[y1 - y - h:y1 - y, x - x0:x - x0 + w] = fetch.tile(svc, x, y, w, h, 1)
    np.save(f, A); return A
def pick(A, b, q): x0, _, _, y1 = b["box"]; return A[np.clip((y1 - q[:, 1]).astype(int), 0, A.shape[0] - 1), np.clip((q[:, 0] - x0).astype(int), 0, A.shape[1] - 1)]
def smooth(z, w, k):
    """The level along the deck: values one metre apart, their weights, and how stiff the line is."""
    n = len(z); D = sp.diags([1., -2., 1.], [0, 1, 2], shape=(n - 2, n)); return spsolve((sp.diags(w) + k * D.T @ D).tocsc(), w * z)
def deck(b, c, A):
    """c: the middle of the road, one metre apart. The survey saw the road, the sea through gaps between it and the railings, cars, and cables."""
    d = heading(c); n = np.column_stack([-d[:, 1], d[:, 0]]); S = np.array([pick(A, b, c[:, :2] + n * o) for o in np.arange(-2.5, 2.6, .5)]); z = np.nanpercentile(S, 60, axis=0); m = ni.maximum_filter1d(ni.median_filter(z, 9), 41); m = ni.uniform_filter1d(m, 41)
    for e in (3, 1.5, .7, .4, .4, .4): w = np.where(np.abs(z - m) < 3 * e, (1 - np.clip(np.abs(z - m) / (3 * e), 0, 1) ** 2) ** 2, 0) + 1e-6; m = smooth(z, w, 3e4)
    ok = np.abs(z - m) < .3; print(f"  {b['name']}: {len(c) - 1} m, {ok.mean():.0%} of the survey within 30 cm of the deck line, longest stretch without {max(np.diff(np.r_[-1, np.nonzero(ok)[0], len(ok)])) - 1} m; {m[0]:.1f} at the start, highest {m.max():.1f}, {m[-1]:.1f} at the end"); return m

def hash2(a, b):
    """The page's hash(a, b), which places the trees of a dense wood; cells.py has it too, but needs the raw data to load."""
    m = 0xffffffff; h = (np.asarray(a, "i8") * 374761393 + np.asarray(b, "i8") * 668265263) & m; h = ((h ^ h >> 13) * 1274126177) & m; return (h ^ h >> 16) / 4294967296
def thin(B, ij, c, b):
    """The survey's treetops include the deck, the tower and the backstays of the bridge: those are no trees. Returns how many were taken out."""
    t = B["t"].reshape(320, 320).copy(); r, k = np.mgrid[0:320, 0:320]; dense = lambda: ni.uniform_filter((t > 0).astype("f4"), 3, mode="nearest") > .5; d = dense(); fx, fy = hash2(ij[0] * 8191 + k, ij[1] * 131071 + r), hash2(r + 77, k + ij[0]); s = (fy * 8).astype(int) * 8 + (fx * 8).astype(int); s[(t > 0) & ~d] = B["ts"]
    fx, fy = np.where(d, fx, ((s & 7) + .5) / 8), np.where(d, fy, ((s >> 3) + .5) / 8); q = np.dstack([ij[0] * 2000 + (k + fx) * 6.25, ij[1] * 2000 + 2000 - (r + fy) * 6.25]); T = np.array(b["towers"][0]); h = t & 63
    beside = lambda p: cKDTree(p).query(q)[0]; out = beside(c[:, :2]) < 13; out |= np.hypot(*(q - T.mean(0)).transpose(2, 0, 1)) < 17
    for a, z in zip(np.array(b["anchors"][0])[:, :2], T): out |= (beside(dense2(a, z)) < 6) & (h > 12)
    out &= t > 0; t[out] = 0; B["t"] = t.reshape(B["t"].shape); B["ts"] = s[(t > 0) & ~dense()].astype(B["ts"].dtype); return int(out.sum())
dense2 = lambda a, b: np.array(a) + np.linspace(0, 1, 140)[:, None] * (np.array(b) - a)

def main():
    PAGE, R = Path(sys.argv[1]), pickle.load(open(sys.argv[2], "rb")); D = PAGE / "data/region"; write = "write" in sys.argv
    A, meta = unpack(D / "roads.bin.gz"); Q = join(A["p"], "<i4").reshape(3, -1).T; at = np.r_[0, np.cumsum(A["n"].astype(int))]; L = [np.cumsum(Q[a:b], 0) / [4, 4, 32] for a, b in zip(at[:-1], at[1:])]; mid = [A["o"][a:b].copy() for a, b in zip(at[:-1], at[1:])]; out = []
    near = lambda x, y, one: [k for k, p in enumerate(L) if (A["k"][k] >> 1) == one and np.hypot(*(dense(p, 5.)[1][:, :2] - [x, y]).T).min() < 9]
    for b in BRIDGES:
        T = np.array(b["towers"]); c0 = T.mean((0, 1)); own = near(*c0, int(b["name"] == "Askøybrua")); print(b["name"], "car lines", own); dom, dtm = survey(b, "NHM_DOM_25832"), survey(b, "NHM_DTM_25832")
        if len(own) == 1: c = L[own[0]][:, :2]; c = c[np.hypot(*(c - b["start"]).T) > 3]; c = np.vstack([b["start"], c])
        else:       # one line for each way: the middle between them, from the first landing on
            p, q = [dense(l if l[-1, 1] > l[0, 1] else l[::-1], 1.)[1][:, :2] for l in (L[k] for k in own)]; i = np.argmin(np.hypot(*(p[:, None] - q[None]).transpose(2, 0, 1)), 1); c = (p + q[i]) / 2; c = c[(c[:, 1] > -108) & (c[:, 1] < 890)]
            road = sorted((r["p"][:, :2] for r in R if r["ref"].startswith("FV562 S1D1") and "KD" not in r["ref"] and r["kind"] == "Enkel bilveg" and r["p"][0, 1] > 890 and r["p"][-1, 1] < 1133), key=lambda p: p[0, 1]); c = np.vstack([c[::8], *road, [ON]]); c = c[np.r_[True, np.hypot(*np.diff(c, axis=0).T) > .5]]
        s = length(c); u = np.arange(0, s[-1], 1.); c = np.column_stack([np.interp(u, s, c[:, k]) for k in (0, 1)]); z = deck(b, c, dom); c = np.column_stack([c, z])
        # ---- the car lines ----
        t = cKDTree(c[:, :2])
        for k in own:
            p = L[k]; back = p[-1, 1] < p[0, 1] if len(own) > 1 else False; q = p[::-1] if back else p; o = mid[k][::-1] if back else mid[k]
            e, i = t.query(q[:, :2]); on = (e < 6) & (i > 0); j = np.nonzero(on)[0]; g = dense(q[j[0]:j[-1] + 1], 8.)[1]; e, i = t.query(g[:, :2]); g[:, 2] = z[i]
            if len(own) > 1 and np.hypot(*(q[-1, :2] - c[-1, :2])) > 12:        # on to the hillside, at the same distance from the middle
                a = i[-1]; d = heading(c); n = np.column_stack([-d[:, 1], d[:, 0]]); off = ((g[-1, :2] - c[a, :2]) * n[a]).sum(); m = np.arange(a + 8, len(c), 8); g = np.vstack([g, np.column_stack([c[m, :2] + n[m] * off, z[m]])])
            f = np.interp(length(g), length(q[j[0]:j[-1] + 1]), o[j[0]:j[-1] + 1]).round().astype(o.dtype); land = q[:j[0]].copy(); was = q[j[0], 2]
            if len(land): r = length(q)[j[0]] - length(q)[:j[0]]; land[:, 2] += (g[0, 2] - was) * step(1 - r / 30)
            q = np.vstack([land, g, q[j[-1] + 1:]]); o = np.concatenate([o[:j[0]], f, o[j[-1] + 1:]]); dz = np.abs(np.diff(q[:, 2])) / np.maximum(np.diff(length(q)), 1); print(f"  line {k}: {len(p)} points, now {len(q)}; joins the land {g[0, 2] - was:+.2f} m, steepest {dz.max():.1%}, ends at {q[-1].round(1).tolist()}")
            L[k], mid[k] = (q[::-1], o[::-1]) if back else (q, o)
        # ---- what the page draws ----
        s = [float(np.argmin(np.hypot(*(c[:, :2] - m).T))) for m in T.mean(1)]; ends = [s[0] - b["side"][0], s[1] + b["side"][1]] if "side" in b else None; keep = np.unique(np.r_[np.arange(0, len(c), 8), len(c) - 1])
        q = dict(name=b["name"], since=b["since"], p=c[keep].round(2).tolist(), edge=b["edge"], towers=[[[*v, round(float(np.nanmin(pick(dtm, b, np.array([v])))), 1)] for v in w] for w in b["towers"]], s=s, top=b["top"], low=b["low"], spread=b["spread"], ground=pick(dtm, b, c)[::8].round(1).tolist())
        for k, v in (("path", b.get("path")), ("side", ends), ("anchors", b.get("anchors"))):
            if v is not None: q[k] = v
        out.append(q); print("  towers at", s, "main span %.0f m" % np.hypot(*np.diff(T.mean(1), axis=0)[0]))
    f = D / "-3_-1.bin.gz"; B, m = unpack(f); B = dict(B); n = len(m["bridges"]); m["bridges"] = [g for g in m["bridges"] if not all(-5656 < x < -5640 and -115 < y < -80 for x, y, _ in g["p"])]; print(n - len(m["bridges"]), "decks taken out of the square -3_-1, and", thin(B, (-3, -1), c, b), "trees that are parts of the bridge")
    if not write: return
    save(f, B, m); (D / "crossings.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False)); W = [(p * [4, 4, 32]).round().astype(int) for p in L]
    A = dict(A); A["p"] = split(np.vstack([np.diff(p, axis=0, prepend=[[0, 0, 0]]) for p in W]).astype("<i4").T.copy()); A["n"] = np.array([len(p) for p in W]).astype(A["n"].dtype); A["o"] = np.concatenate(mid); save(D / "roads.bin.gz", A, meta); print("written: crossings.json, roads.bin.gz and -3_-1.bin.gz")
if __name__ == "__main__": main()
