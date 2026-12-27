"""Every building of a block with its traced body and its photographed colours, in the form that cells.py and extras.py read (homes.apply).

  python3 houses.py [I,J ...]     work/homes/I_J.pkl

Bodies come from shapes.py, moved onto the pictures by walls.py; colours from walls.py; the year from the city's table of lots; garage doors stand where a driveway meets a wall on the street side.
A house photographed from the street has the colours and material of that photograph (street.py). Straight down, the pictures hardly show the walls of a small house (RESULTS.md), so every other house takes the finish of a photographed one
like it in age, size, height and place, and in colour where an angled picture shows the house: a guess, marked so. Larger buildings keep what walls.py read.
Not known either, and drawn from a steady random number for each house: where on the front the door is, its colour, and shutters."""
import hashlib, pickle, sys, time
from multiprocessing import Pool
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
import numpy as np, shapely, shapely.ops
from shapely.geometry import LineString, Point, box
from common import *
import cells, grid, homes, known, region
from shapes import free, rot
BRICK = lambda c, big=False: c[0] > (1.31 if big else 1.42) * c[1] and c[0] > (1.5 if big else 1.6) * c[2] and c[0] < .5 and c[1] < .27        # big buildings are seldom clad in brown boards
def body(T, parts):
    """The parts with their walls set back under the eaves."""
    P = []
    for k, (q, kind, e, sl, _) in enumerate(parts):
        g = list(q); over = .4 if min(q[2] - q[0], q[3] - q[1]) > 5 else .25; fr = free(k, parts)
        for s, f in enumerate(fr):
            if f: g[s] += over if s < 2 else -over
        u, v = np.array([(g[0] + g[2]) / 2] * 2 + [g[0], g[2]]), np.array([g[1], g[3]] + [(g[1] + g[3]) / 2] * 2); l = homes.lift(kind, q, u, v); e += sl * float(max(l[:2].mean() if kind == "u" else l[2:].mean() if kind == "v" else l.min(), 0)); P.append((tuple(map(float, g)), kind, float(max(e, 2.3)), float(sl)))
    return dict(th=T["th"], o=T["o"], R=rot(T["th"]), parts=P)
def norm(u): return np.array([u[1], -u[0]])
def cell(l): n = max(1, np.floor((l - .5) / 2.35)); return (l - .3) / n, int(n)
def fronts(W):
    """Whole walls (corner, direction, length) from the pieces of roofs.py and homes.solid."""
    out = {}
    for q in W: u = (q[2:4] - q[:2]) / max(np.hypot(*(q[2:4] - q[:2])), 1e-6); s = q[:2] - u * q[6]; out.setdefault((*np.round(s, 1), round(float(q[7]), 1)), (s, u, float(q[7])))
    return list(out.values())
def block(k):
    cells.ready(*k)
    i, j = k; stem = f"{i}_{j}"; w = (i * C - 20, j * C - 20, i * C + C + 20, j * C + C + 20); B = pickle.load(open(WORK / "cells" / f"{stem}.pkl", "rb"))["bld"]; f = WORK / "walls" / f"{stem}.pkl"; seen = pickle.load(open(f, "rb")) if f.exists() else {}; SH = pickle.load(open(WORK / "shapes" / f"{stem}.pkl", "rb")); D, Z = grid.Grid(cells.surface(w), w, .5), grid.Grid(cells.height(w), w, 1)
    g = pickle.load(open(WORK / "homes" / f"{stem}_ground.pkl", "rb")); pave = shapely.union_all(g["drive"] + g["dark"] + g["parking"]); shapely.prepare(pave); R = pickle.load(open(WORK / "feat" / f"{stem}.pkl", "rb"))["road"]; streets = [LineString(np.asarray(c)[:, :2]) for t, c in R if t["highway"] in cells.CAR and t["highway"] != "service" and not t.get("bridge")]; T = shapely.STRtree(streets)
    # the biggest building of a lot with living space is the house
    lot = {}; own = {}
    for n, b in enumerate(B):
        for q in LT.query(b["poly"].representative_point(), "intersects"): lot[n] = int(q); own.setdefault(int(q), []).append(n); break
    main = {max(v, key=lambda n: B[n]["poly"].area): q for q, v in own.items() if LOT[q][0]["area"]}; lent = []; kin = {}; TB = shapely.STRtree([b["poly"] for b in B]); out, more, N = {}, [], dict(buildings=len(B), houses=len(main), bodies=0, photographed=0, guessed=0, unknown=0, brick=0, two=0, porches=0, garages=0, chimneys=0); tint = {}
    for n in sorted(range(len(B)), key=lambda n: n not in main):
        b = B[n]; o = {}; poly = b["poly"]; of, piece = (b["id"].split("#") + ["0"])[:2] if "of" in b["tags"] else (b["id"], None); size = b["tags"].get("whole", poly.area); rng = np.random.default_rng(int(hashlib.sha256(b["id"].encode()).hexdigest()[:12], 16)); c = COL.get(of) or {}; q = lot.get(n); L = LOT[q][0] if q is not None else {}; year = L.get("year", 0); house = piece is None and (n in main and size < 700 or size < 420 and b["tags"].get("building") in ("house", "detached", "terrace", "semidetached_house", "residential") and size > 60); small = piece is None and n not in main and poly.area < 75
        # ---- colours
        top = (c.get("roofs") or {}).get(int(piece)) if piece is not None else c.get("roof")
        if top: o["roof"] = np.clip(top, .02, .6)
        if piece is not None and (COL.get(b["id"]) or {}).get("piece"): c = c | dict(wall=COL[b["id"]]["wall"], halves=None)       # this part was seen at an angle
        tone, sure = (known.vivid(c["wall"][0]), c["wall"][3] > 3) if c.get("wall") else (None, False); K = known.of(b["tags"].get("name"), of)
        if K:
            o.update(wall=K["wall"], second=K["wall"], mat=K["mat"]); out[b["id"]] = o; N["known"] = N.get("known", 0) + 1
            top = K["roof"] if b["slope"] > .12 else K["flat"]
            if top is not None: o["roof"] = top
            continue
        finish = STREET.get(b["id"])
        if finish: N["street"] = N.get("street", 0) + 1
        elif small and q in tint: tone, sure = tint[q], False
        elif house or small or size < 420:
            # homes that share a wall are one row and get one finish
            row = None if small else next((kin[m] for m in TB.query(poly, "dwithin", .4).tolist() if m in kin), None); finish = row or like(b, year, SLANT.get(b["id"]), rng, lent); kin[n] = finish; N["guessed"] += 1; N["angled"] = N.get("angled", 0) + (b["id"] in SLANT)
        elif not sure: out[b["id"]] = o; N["unknown"] += 1; continue       # a big building that no picture shows keeps the usual colours of its kind (paint.py)
        else: N["photographed"] += 1
        h2 = c.get("halves"); big = not (house or small or size < 420); sure = sure and not finish; tone = finish["wall"] if finish else tone; raw = known.vivid(c["wall"][0], known.VIVID) if sure else tone; mat = 1 if BRICK(raw, big) else 2; second = tone
        if mat == 2 and sure and h2 and h2[2] > 1 and b["eave"] - b["zb"] > 4 and BRICK(known.vivid(h2[1], known.VIVID)) and not BRICK(known.vivid(h2[0], known.VIVID)): mat, tone, second = 3, known.vivid(h2[1]), known.vivid(h2[0])
        if finish:
            mat, tone, second = finish["mat"], finish["wall"], finish["second"]
            if "roof" not in o and finish["roof"] is not None: o["roof"] = np.clip(finish["roof"], .02, .6)
        N["brick"] += mat == 1; N["two"] += mat == 3; o["wall"] = tone; o["seen"] = b["id"] in STREET
        if q is not None and not small and n in main: tint[q] = second
        if house or small or mat != 2: o.update(mat=mat, second=second)
        # ---- the street it stands on
        c0 = np.array(poly.centroid.coords[0]); near_ = streets[T.nearest(Point(c0))] if len(streets) else None; d = None
        if near_ is not None: p = np.array(shapely.ops.nearest_points(near_, Point(c0))[0].coords[0]); d = (p - c0) / max(np.hypot(*(p - c0)), .1)
        TR = seen[b["id"]]["T"] if b["id"] in seen and seen[b["id"]]["T"] else SH.get(b["id"], (0, 0, None))[2]; porch = None
        if TR is not None and (house or poly.area < 700):
            parts = list(TR["parts"]); face = rot(TR["th"]) @ d if d is not None else None
            if house and face is not None and len(parts) > 1:       # a low, shallow part before the front is a porch with posts
                ax = int(abs(face[1]) > abs(face[0])); up = face[ax] > 0; m0 = parts[0][0]
                for m, (r, kind, e, sl, _) in enumerate(parts[1:], 1):
                    deep, wide = r[ax + 2] - r[ax], r[3 - ax] - r[1 - ax]; gap = r[ax] - m0[ax + 2] if up else m0[ax] - r[ax + 2]; meet = min(r[3 - ax], m0[3 - ax]) - max(r[1 - ax], m0[1 - ax])
                    if 1.1 < deep < 3.4 and wide > 1.7 and abs(gap) < .8 and meet > .7 * wide and e < 3.7 and parts[0][2] > e + .5: mid = np.zeros(2); mid[1 - ax] = (r[1 - ax] + r[3 - ax]) / 2; mid[ax] = m0[ax + 2] - .4 if up else m0[ax] + .4; porch = (mid @ rot(TR["th"]) + TR["o"], wide - .3, deep + .2, min(e, 3.)); del parts[m]; break
            F = body(TR, parts); z = b["zb"]
            if d is not None and house: e = poly.intersection(LineString([c0, c0 + d * 40])).length + 1.2; z = float(np.median(Z.at(*(c0 + d * np.array([[e], [e + .8]])).T))); z = float(np.clip(z - .15, b["zb"] - .5, b["zb"] + 3.2)); o["base"] = z
            # the tracer counts heights from its own foot
            off = TR["z0"] - z; F["parts"] = [(r, kind, max(e + off, 2.2), sl) for r, kind, e, sl in F["parts"]]; S = homes.solid(b | dict(zb=z), F)
            if S and len(S["v"]) <= 255: o["mesh"] = S; N["bodies"] += 1; b = b | dict(zb=z)
            elif "base" in o: del o["base"]
        W = o["mesh"]["walls"] if "mesh" in o else b["walls"]; eave = (o["mesh"]["eave"] if "mesh" in o else b["eave"]) - b["zb"]
        put = lambda kind, p, nn, *z: more.append([kind, round(float(p[0]), 2), round(float(p[1]), 2), round(float(b["zb"]), 2), round(float(np.arctan2(-nn[0], nn[1])), 3), *z]); walls = fronts(W) if d is not None else []
        def gate(limit):
            """The wall on the street side that a driveway runs up to: corner, direction, first and last window place, width of a place."""
            best = None
            for s, u, l in walls:
                m = norm(u); cw, cn = cell(l)
                if l < 2.9 or m @ d < limit: continue
                at = np.array([[shapely.contains_xy(pave, *(s + u * (.15 + (z + .5) * cw) + m * r + u * t)) for r in (1., 2., 3., 4.) for t in (-.8, 0, .8)] for z in range(cn)]).mean(1); z = int(np.argmax(at))
                if at[z] > .8 and (best is None or at[z] * l > best[0]): two = z + 1 < cn and at[z + 1] > .75; best = (at[z] * min(l, 8), s, u, l, z, z + two, cw)
            return best
        if small and 13 < poly.area:
            o["lot"] = True; b2 = gate(.6)
            if b2: _, s, u, l, z0, z1, cw = b2; wide = min(4.9 if z1 > z0 and l > 5.4 else 2.6, l * .86); mid = np.clip(.15 + (z0 + z1 + 1) / 2 * cw, wide / 2 + .1, max(l - wide / 2 - .1, wide / 2 + .1)); put("g", s + u * mid, norm(u), round(wide, 2), 2.1, 0 if rng.random() < .7 else 1); N["garages"] += 1
        if house and walls:
            floors = 1 if eave < 4.3 else 2 if eave < 7.6 else 3; o["floor"] = float(np.clip((eave - .4) / floors, 2.35, 3.2)); o["stories"] = floors
            s, u, l = max(walls, key=lambda q: (norm(q[1]) @ d > .7) * 100 + min(q[2], 14) * (norm(q[1]) @ d) - (3 * abs((porch[0] - q[0]) @ norm(q[1])) if porch else 0)); nn = norm(u); o["front"] = float(np.arctan2(-nn[0], nn[1])); cw, cn = cell(l); taken = []; o["gate"] = 15
            b2 = gate(.6) if year > 1925 else None
            if b2 and eave < 7.6:
                _, s2, u2, l2, z0, z1, cw2 = b2; wide = min(4.9 if z1 > z0 else 2.6, l2 * .9); mid = np.clip(.15 + (z0 + z1 + 1) / 2 * cw2, wide / 2 + .1, max(l2 - wide / 2 - .1, wide / 2 + .1)); put("g", s2 + u2 * mid, norm(u2), round(wide, 2), 2.15, 0 if rng.random() < .7 else int(rng.integers(1, 3))); N["garages"] += 1
                if l2 == l and np.allclose(s2, s): taken = list(range(z0, z1 + 1)); o["gate"] = min(z0, 15)
            if porch: e = int(np.clip(((porch[0] - s) @ u - .15) / cw + (rng.random() < .6) * rng.choice((-1, 1)) * (porch[1] > 4) * .9, 0, cn - 1))
            else: e = cn // 2 if cn < 3 or floors > 1 and rng.random() < .5 else int(rng.integers(0, cn))
            if e in taken: e = next((z for z in sorted(range(cn), key=lambda z: abs(z - e)) if z not in taken), e)
            o["door"] = min(e, 14); o["length"] = l; put("d", s + u * (.15 + (e + .5) * cw), nn, int(rng.integers(0, 6)))
            if porch: x = float(np.clip((porch[0] - s) @ u, porch[1] / 2 - .2, max(l - porch[1] / 2 + .2, porch[1] / 2 - .2))); put("p", s + u * x, nn, round(porch[1], 2), round(porch[2], 2), round(max(porch[3], 2.4), 2)); N["porches"] += 1
            o["shut"] = bool(1935 < year < 1995 and rng.random() < .35)
            if "mesh" in o:       # a chimney stands out of the roof in the survey
                x0, y0, x1, y1 = poly.bounds; X, Y = np.meshgrid(np.arange(np.floor(x0) + .25, x1, .5), np.arange(np.floor(y0) + .25, y1, .5)); xy = np.column_stack([X.ravel(), Y.ravel()]); uv = (xy - F["o"]) @ F["R"].T; zr, who = homes.height(F, uv); dz = D.at(*xy.T) - b["zb"] - zr; idx = np.nonzero((dz > .45) & (dz < 2.6) & (who == 0))[0]; spots = []
                if len(idx):
                    G = shapely.union_all([box(*(uv[q2] - .27), *(uv[q2] + .27)) for q2 in idx])
                    for p in (G.geoms if hasattr(G, "geoms") else [G]):
                        if .2 < p.area < 2.2: q2 = np.array(p.centroid.coords[0]); ring = np.hypot(*(uv - q2).T); m = (ring > 1.) & (ring < 2.2) & (who == 0); spots.append((float((np.abs(dz[m]) < .4).mean()) if m.any() else 0, q2))
                r, kind, e0, sl = F["parts"][0]
                for v, q2 in sorted(spots, key=lambda t: -t[0])[:1]:
                    if v > .7: p = q2 @ F["R"] + F["o"]; zr = float(homes.height(F, q2[None])[0][0]); top = e0 + sl * min(r[2] - r[0], r[3] - r[1]) / 2 + .75; more.append(["c", round(float(p[0]), 2), round(float(p[1]), 2), round(b["zb"] + zr - .5, 2), round(float(F["th"]), 3), round(max(top, zr + .9) - zr + .5, 2)]); N["chimneys"] += 1
        out[b["id"]] = o
    pickle.dump(dict(homes=out, more=more, tally=N), open(WORK / "homes" / f"{stem}.pkl", "wb")); return k, N
def traits(poly, tall, year): c = poly.centroid; return np.array([(year or 1945) / 12, np.log(max(poly.area, 20)) / .35, tall / 1.5, c.x / 1500, c.y / 1500])
def like(b, year, slant, rng, lent):
    """The finish of a photographed house like this one. The same finish is not lent twice within 70 m."""
    c = np.array(b["poly"].centroid.coords[0]); d = ((DONOR - traits(b["poly"], b["eave"] - b["zb"], year)) ** 2).sum(1) + LOUD       # turquoise and purple stay with the houses that have them
    if slant is not None: d += (((TINT - lab(slant)) / np.array([10, 7, 7])) ** 2).sum(1)
    for k, at in lent:
        if np.hypot(*(at - c)) < 70: d[k] += 1e3
    q = np.argsort(d)[:4 if slant is not None else 10]; k = int(rng.choice(q)); lent.append((k, c)); f = FINISH[k]; v = np.exp(rng.normal(0, .06)); return f | dict(wall=np.clip(f["wall"] * v, .012, .82), second=np.clip(f["second"] * v, .012, .82), roof=None)
if __name__ == "__main__":
    K = [tuple(map(int, q.split(","))) for q in sys.argv[1:]] or region.candidates(); LOT = pickle.load(open(RAW / "lots.pkl", "rb")); LT = shapely.STRtree([g for _, g in LOT]); COL = pickle.load(open(WORK / "colours.pkl", "rb")); t = time.time(); S = {}; from street import lab
    STREET = pickle.load(open(WORK / "street" / "colours.pkl", "rb")); DONOR, FINISH = [], []
    for p in sorted((WORK / "cells").glob("*.pkl")):
        for b in pickle.load(open(p, "rb"))["bld"] if p.stem.count("_") == 1 else []:
            if b["id"] in STREET and b["poly"].area < 700: k = LT.query(b["poly"].representative_point(), "within"); DONOR.append(traits(b["poly"], b["eave"] - b["zb"], LOT[k[0]][0]["year"] if len(k) else 0)); FINISH.append(STREET[b["id"]])
    DONOR = np.array(DONOR); TINT = lab(np.array([f["wall"] for f in FINISH])); LOUD = np.maximum(np.hypot(*TINT[:, 1:].T) - np.where([f["mat"] == 1 for f in FINISH], 40, 20), 0) ** 2 / 9; f = WORK / "light.npz"; SLANT = {}
    if f.exists():       # colours read from angled pictures alone: only these see the walls of a small house
        Z = np.load(f, allow_pickle=True); q = np.array(["-" in str(y) for y in Z["years"]])[Z["Y"]]; H, own, v = Z["H"][q], Z["own"][q], Z["v"][q]
        for h in np.unique(H): m = H == h; SLANT[Z["ids"][h]] = np.exp((own[m] * v[m, None]).sum(0) / v[m].sum())
    f = WORK / "since.pkl"; from photos import YEARS
    for i, y in (pickle.load(open(f, "rb")) if f.exists() else {}).items():
        if y == YEARS[-1]: COL.pop(i, None)       # first seen in the last pictures: they may show bare timber and wrapping
    with Pool(int(os.environ.get("JOBS", 4))) as p:
        for k, n in p.imap_unordered(block, K):
            for q, v in n.items(): S[q] = S.get(q, 0) + int(v)
    if not sys.argv[1:]:
        import json; r = Path(__file__).resolve().parents[1] / "results"; r.mkdir(exist_ok=True); (r / "houses.json").write_text(json.dumps(S, indent=1) + "\n")
    print(len(K), "blocks", S, f"{time.time() - t:.0f}s")
