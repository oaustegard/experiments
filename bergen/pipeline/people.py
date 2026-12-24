"""People for the page, made from GNM, Google's statistical model of the human body (Apache 2.0). Run with AREA=flatoy; needs gnm_body.npz as described in ../../rider-bodies/RESULTS.md.
Uses the posing code of ../../rider-bodies/pipeline/bake.py. Writes two packs to data/bodies:
top.bin.gz     three people in fixed poses on the top of Håøy, after a photograph; the faces are the model's own, not anyone's
folk.bin.gz    hikers and skaters that move: each mesh is tied to 15 bones, and `clips` holds where the bones are through a step, a stride on skates and so on
Figures face +x, y is to their left, and z = 0 is the ground."""
import sys, json, gzip
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "rider-bodies/pipeline"))
import bake, fast_simplification, trimesh
from bake import M, BONES, SIDE, unit, turn, neighbours, normals, ramp, measures
OUT = Path(__file__).resolve().parents[3] / "oaustegard.github.io/fun-and-games/bergen/data/bodies"
X, Y, Z = np.eye(3); rad = np.radians; J, _R = M.j, None
_, J0 = M.shape(np.zeros(352)); dist = lambda a, b: np.linalg.norm(J0[J[a]] - J0[J[b]])
THIGH, SHIN = dist("left_leg", "left_knee"), dist("left_knee", "left_foot"); bake.UPPER, bake.FORE = dist("left_arm", "left_elbow"), dist("left_elbow", "left_hand")
MATTE, TINT, GLOSS = 0, 2, 5

def joint(a, b, l, k, hint):
    """Where the middle joint of a limb from a to b goes, bent towards `hint`; and the end, pulled in if it is out of reach."""
    d = b - a; D = min(np.linalg.norm(d), (l + k) * .997); d = unit(d); c = (l * l + D * D - k * k) / (2 * l * D); p = unit(hint - d * (hint @ d)); return a + d * l * c + p * l * np.sqrt(max(0, 1 - c * c)), a + d * D
def mat(x, y, z, o): return [*x, 0, *y, 0, *z, 0, *o, 1]
def limb(a, b, front): z = unit(b - a); y = unit(front - z * (front @ z)); return mat(np.cross(y, z), y, z, a)
def rot(yaw=0, pitch=0, roll=0): return turn(Z, rad(yaw)) @ turn(Y, rad(pitch)) @ turn(X, rad(roll))

def pose(modes, hip=(.015, 0, .885), pelvis=(0, 0), back=(0, 3, 0), ankles=None, toes=((-9, 0), (9, 0)), knees=None, wrists=None, elbows=None, hands=None, thumbs=None, head=(0, 0, 0), curl=(18, 24, 14), thumb=(0, 8), flex=3, wide=.168):
    """Every pair is right, then left. pelvis: turn and tilt sideways. back: turn, lean forward, lean to the side. toes: turn out, pitch. head: turn, nod, tilt, all in degrees and absolute. Places in metres."""
    sg = np.array([-1, 1]); hip = np.array(hip, float); P = rot(pelvis[0], 0, pelvis[1]); T = rot(*back); H = rot(*head); hips = [hip + P @ np.array([0, s * .096, 0]) for s in sg]
    # the shoulders sit where an even bend of the back puts them
    mid = hip + rot(back[0], back[1] * .5, back[2] * .5) @ np.array([-.02, 0, .24]) + T @ np.array([-.016, 0, .258]); S = [mid + T @ np.array([0, s * wide, 0]) for s in sg]
    feet = [rot(sg[i] * abs(toes[i][0]) if toes[i][0] * sg[i] >= 0 else toes[i][0], toes[i][1]) for i in (0, 1)]; ankles = [np.array(a, float) for a in ankles or [(-.04, s * .115, .08) for s in sg]]
    knees = knees or [feet[i] @ X for i in (0, 1)]; kn, an = zip(*[joint(hips[i], ankles[i], THIGH, SHIN, np.array(knees[i], float)) for i in (0, 1)])
    wrists = [np.array(w, float) for w in wrists or [(.03, s * .27, .86) for s in sg]]; elbows = elbows or [(-1, s * .35, -.1) for s in sg]; el, wr = zip(*[joint(S[i], wrists[i], bake.UPPER, bake.FORE, np.array(elbows[i], float)) for i in (0, 1)])
    hands = [unit(np.array(h, float)) for h in hands or [wr[i] - el[i] for i in (0, 1)]]; thumbs = [np.array(t, float) for t in thumbs or [(1, -s * .25, .2) for s in sg]]
    neck = mid + T @ (J0[J["neck"]] - (J0[J["left_arm"]] + J0[J["right_arm"]]) / 2); half = T @ turn(*(lambda q: (unit(np.array([q[2, 1] - q[1, 2], q[0, 2] - q[2, 0], q[1, 0] - q[0, 1]]) + 1e-9), .5 * np.arccos(np.clip((np.trace(q) - 1) / 2, -1, 1))))(T.T @ H))
    eyes = neck + half @ (J0[J["head"]] - J0[J["neck"]]) + H @ ((J0[J["left_eye"]] + J0[J["right_eye"]]) / 2 - J0[J["head"]]); Ho = eyes - H @ np.array([.078, 0, -.018]); right = lambda r: (-r[:, 1], r[:, 0], r[:, 2])
    hb = [np.stack([h, (t := unit(thumbs[i] - h * (thumbs[i] @ h))), np.cross(h, t)]) for i, h in enumerate(hands)]
    bake.POSES["now"] = dict(torso=[mat(*right(T), mid)], hips=[mat(*right(P), hip)], head=[mat(*H.T, Ho)], thigh=[limb(hips[i], kn[i], feet[i] @ X) for i in (0, 1)], shin=[limb(an[i], kn[i], feet[i] @ X) for i in (0, 1)], foot=[mat(*feet[i].T, an[i]) for i in (0, 1)],
        upper=[limb(S[i], el[i], X) for i in (0, 1)], fore=[limb(el[i], wr[i], X) for i in (0, 1)], bones={**{f"hand{i}": mat(*hb[i], wr[i]) for i in (0, 1)}, **{f"fore{i}": limb(el[i], wr[i], X) for i in (0, 1)}})
    bake.KIND["now"] = dict(flex=flex, curl=curl, thumb=thumb); return bake.pose("now", modes)

# ---- the full mesh without mouth and eyeballs' insides --------------------------------------------------------------------------
W = bake.bind_weights(); hidden = sum(M.group[k] for k in ("upper_teeth_and_gums", "lower_teeth_and_gums", "tongue", "mouth_sock", "eye_interiors")) > .5
F = M.tri[~hidden[M.tri].any(1)]; used = np.unique(F); F = np.searchsorted(used, F); W = W[used]; NB = neighbours(F, len(used)); B = {n: i for i, n in enumerate(BONES)}
hexes = lambda h: np.array([h >> 16, h >> 8 & 255, h & 255], float)

class Dressed:
    """A posed body with clothes: `v` the vertices, `col` and `kind` what each looks like. The rules read `k`, measures along the body at rest."""
    def __init__(s, modes, **p):
        V0, J1, V, info = pose(modes, **p); kit, tone = measures(V0, J1, bake.bind_weights()); s.V, s.rest, kit, s.tone = V[used], V0[used], kit[used], tone[used]; s.arm, s.leg, s.up, s.hair = kit.T; s.stretch = info["k"]
        s.eye = s.rest - (J1[J["left_eye"]] + J1[J["right_eye"]]) / 2; s.n0 = normals(s.rest, F); s.foot = ramp(W[:, B["foot0"]] + W[:, B["foot1"]], .35, .65); s.nape = s.up - .55 * np.maximum(abs(s.rest[:, 1]) - .055, 0) + .45 * s.rest[:, 0]; s.lips = s.tone[:, 1].copy()
        for _ in range(6): s.lips = np.maximum(s.lips, NB @ s.lips)
        s.side = np.where(s.rest[:, 1] < 0, -1, 1); s.off = np.zeros(len(used)); s.extra = []
        s.rules = []; s.trunk = (s.arm < .07) & (s.leg < .1)
    def smooth(s, w, k):
        for _ in range(k): s.V = s.V + np.asarray(w, float)[:, None] * .6 * (NB @ s.V - s.V)
    def clothe(s, sleeve=.5, hem=-.08, collar=.565, top=.014, trouser=.80, legs=.012, shoe=.012, soft=10, folds=1.):
        a, l, u = s.arm, s.leg, s.up; s.smooth(ramp(-abs(u - .03), -.2, -.08) * (l < .22), 50); s.smooth(ramp(u, .1, .2) * (1 - ramp(u, .45, .55)) * (a < .05), 14); s.smooth(ramp(s.foot, .3, .7), 25)
        on = (s.nape < collar) & (a < sleeve) & (u > hem); low = (u <= hem + .04) & (l < trouser) | (l > 0) & (l < trouser) & ~on; s.on, s.low = on, low
        s.V = s.V + normals(s.V, F) * (on * top * (1 - .7 * ramp(u, .34, .44) * (a < .2)) + low * ~on * legs + .013 * s.foot * (shoe > 0))[:, None]; s.smooth((on | low) * .9, soft); s.smooth(ramp(-abs(a - .03), -.12, -.03) * (u > .3), 24); t = np.arctan2(s.rest[:, 1] - s.side * .13, s.rest[:, 0])
        f = lambda q, c, r, k: np.exp(-((q - c) / r) ** 2) * np.sin(q * k * .6 + 1.7 * np.sin(t + c * 9) + .8 * np.sin(2 * t)) * (.55 + .45 * np.sin(t * 1.5 + c * 20))
        s.off += folds * (on * .0032 * (f(a, .27, .07, 190) + f(a, sleeve - .05, .05, 230)) + on * (a < .02) * .003 * f(u, .04, .1, 140) + low * (l > .1) * .0032 * (f(l, .42, .09, 150) + f(l, trouser - .08, .07, 170))); return s
    def raise_(s, w, h): s.off += np.asarray(w, float) * h; return s
    def lump(s, w, size, r=.012, seed=1):
        """Uneven growth, for curls and beards."""
        g = np.random.default_rng(seed); q = g.normal(size=(24, 3)) / r; ph = g.random(24) * 6.28; s.off += np.asarray(w, float) * size * np.clip(np.sin(s.rest @ q.T + ph).sum(1) / 5, -1, 1); return s
    def paint(s, f): s.rules.append(f); return s              # f(k) gives (where 0..1, colour, kind)
    def add(s, v, f, hexcol, bone="torso", kind=MATTE): s.extra.append((np.asarray(v, float), np.asarray(f, int), hexcol, bone, kind)); return s
    def finish(s, tris, fine=.011, printed=None, dots=.0055):
        """Down to `tris` triangles. Those that two colours meet in are cut up until their sides are shorter than `fine` metres, so that cloth has edges; where `printed` says so, all are, down to `dots`."""
        V = s.V + normals(s.V, F) * s.off[:, None]; v, f = fast_simplification.simplify(V.astype("f4"), F.astype("i4"), target_count=tris, agg=4); tm = trimesh.Trimesh(V, F, process=False)
        def look(v): _, _, t = trimesh.proximity.closest_point(tm, v); bc = np.clip(trimesh.triangles.points_to_barycentric(V[F[t]], v), 0, 1); bc /= bc.sum(1, keepdims=True); return lambda a: np.einsum("ij,ij...->i...", bc, a[F[t]])
        keys = lambda at: {q: at(getattr(s, q).astype(float)) for q in ("arm", "leg", "up", "hair", "tone", "rest", "eye", "n0", "foot", "side", "nape", "lips")}
        def colour(k):
            col = np.tile(hexes(s.skin), (len(k["arm"]), 1)) * (.62 + .38 * k["tone"][:, :1]); kind = np.zeros(len(col), int); lip = k["tone"][:, 1:2]; col = col * (1 - lip * .5) + col * np.array([.8, .45, .42]) * lip * .5
            for r in s.rules:
                wh, c, kd = r(k); wh = np.clip(np.asarray(wh, float), 0, 1); col = col * (1 - wh[:, None]) + (hexes(c) if isinstance(c, int) else c) * wh[:, None]; kind = np.where(wh > .5, kd, kind)
            return col, kind
        for _ in range(6):
            k = keys(look(v)); c, kd = colour(k); e = np.linalg.norm(v[f] - v[np.roll(f, 1, 1)], axis=2).max(1); g = np.where((np.ptp(c[f], axis=1).max(1) + 99 * (np.ptp(kd[f], axis=1) > 0) > 40) & (e > fine) | (printed(k)[f].any(1) & (e > dots) if printed else False))[0]
            if not len(g): break
            v, f = trimesh.remesh.subdivide(v, f, g)
        at = look(v); n = unit(at(normals(V, F))); w = at(W); col, kind = colour(keys(at))
        for ev, ef, c, b, kd in s.extra:
            en = normals(ev, ef); f = np.concatenate([f, ef + len(v)]); v = np.concatenate([v, ev]); n = np.concatenate([n, en]); col = np.concatenate([col, np.tile(hexes(c), (len(ev), 1))]); kind = np.concatenate([kind, np.full(len(ev), kd)]); ew = np.zeros((len(ev), len(BONES))); ew[:, B[b]] = 1; w = np.concatenate([w, ew])
        return dict(v=v, f=f, n=n, col=np.concatenate([np.clip(col, 0, 255), kind[:, None]], 1), w=w)

step = lambda x, a, e=.004: ramp(x, a - e, a + e)
def ball(c, r, squash=(1, 1, 1)): m = trimesh.creation.icosphere(2, r); return m.vertices * squash + c, m.faces
SKIN, FAIR = 0xd3a083, 0xdcae93
MAN, WOMAN = bake.MAN, bake.WOMAN; YOUNG = {0: -1.3, 1: -.8}
SEG = {"0": "abcdef", "1": "bc", "2": "abged", "7": "abc", "8": "abcdefg"}
def numeral(ch, y, z, y0, z0, w, h, t):
    """Block numerals, seen from the front: +y is on the reader's right. (y0, z0) is the lower left corner."""
    u, v = (y - y0), (z - z0); box = lambda a, b, c, d: (u > a) & (u < b) & (v > c) & (v < d); S = dict(a=box(0, w, h - t, h), b=box(w - t, w, h / 2, h), c=box(w - t, w, 0, h / 2), d=box(0, w, 0, t), e=box(0, t, 0, h / 2), f=box(0, t, h / 2, h), g=box(0, w, h / 2 - t / 2, h / 2 + t / 2)); return np.any([S[q] for q in SEG[ch]], 0)

# ---- on the top of Håøy ----------------------------------------------------------------------------------------------------------
def boy():
    s = Dressed(YOUNG, ankles=[(-.02, -.14, .08), (.03, .13, .08)], toes=((-16, 0), (12, 0)), wrists=[(-.20, -.07, .93), (-.215, .05, .96)], elbows=[(-.5, -1, .1), (-.5, 1, .1)], hands=[(-.05, .8, -.45), (-.05, -.8, -.45)], thumbs=[(-.2, .3, 1), (-.2, -.3, 1)], back=(-3, 0, 0), head=(-2, 2, -2)); s.skin = FAIR
    s.clothe(sleeve=.52, hem=-.09, collar=.60, top=.022, trouser=.82, legs=.018, soft=12, folds=1.5); k = s; hood = ramp(k.up, .47, .53) * (1 - ramp(k.up, .60, .64)) * (k.arm < .02) * ramp(-k.rest[:, 0], -.03, .04)
    pocket = lambda q: step(q["up"], .02) * (1 - step(q["up"], .175)) * step(q["rest"][:, 0], .03) * (1 - step(abs(q["rest"][:, 1]) + .35 * np.maximum(q["up"] - .07, 0), .135)); s.raise_(hood, .028); s.raise_(pocket(vars(s)), .009); curls = ramp(k.hair, -.004, .012) * (k.up > .55); s.raise_(curls, .022); s.lump(curls, .014, .010, 3)
    grey, dark = 0x9a9a9c, 0x7f7f82; s.paint(lambda q: ((q["leg"] > -.03) | (q["up"] < 0), 0x17181c, MATTE)); s.paint(lambda q: (step(q["n0"][:, 1] * q["side"], .93, .03) * (q["leg"] > .02) * (q["leg"] < .8), 0xe6e6e6, MATTE))
    s.paint(lambda q: (step(q["up"], -.09) * (1 - step(q["nape"], .60)) * (1 - step(q["arm"], .52)), grey, MATTE)); s.paint(lambda q: (np.maximum(step(q["arm"], .475), 1 - step(q["up"], -.045)) * (q["up"] > -.09) * (q["arm"] < .52) * (q["nape"] < .6), dark, MATTE)); edge = lambda q: np.clip(4 * pocket(q) * (1 - pocket(q)), 0, 1); s.paint(lambda q: (edge(q) * .6, 0x6c6c70, MATTE))
    front = lambda q: (q["rest"][:, 0] > .04) & (q["arm"] < .06); yz = lambda q: (q["rest"][:, 1], q["up"])
    s.paint(lambda q: (front(q) * np.any([numeral(c, *yz(q), a, b, .034, .055, .011) for c, a, b in (("2", .005, .385), ("0", .047, .385), ("1", .0, .322), ("7", .047, .322))], 0), 0xe2622b, MATTE)); s.paint(lambda q: (front(q) * np.any([(abs(yz(q)[1] - z) < .006) & (yz(q)[0] > -.085) & (yz(q)[0] < b) for z, b in ((.43, -.012), (.41, -.02), (.39, -.006))] + [(abs(yz(q)[1] - .345) < .011) & (yz(q)[0] > -.085) & (yz(q)[0] < -.004)], 0) * (np.modf(yz(q)[0] * 95 + 50)[0] > .28), 0x2b2f45, MATTE))
    s.paint(lambda q: (step(q["foot"], .5, .1), 0x1b1f2b, MATTE)); s.paint(lambda q: (step(q["foot"], .5, .1) * (1 - step(q["rest"][:, 2], .014)), 0xe8e8e8, MATTE)); face(s, 0x3a2618); return s.finish(7000, printed=lambda q: front(q) & (abs(q['rest'][:, 1]) < .092) & (q['up'] > .32) & (q['up'] < .445))
def face(s, hair, brow=None):
    s.paint(lambda q: (np.maximum(step(q["hair"], 0, .006) * (q["up"] > .55), q["tone"][:, 2] * .55), brow or hair, MATTE)); s.paint(lambda q: ((q["tone"][:, 0] < .55) * .8, 0x4a3a32, MATTE))
def girl():
    s = Dressed({0: -1.5, 1: -.3}, ankles=[(.0, -.17, .08), (.03, .10, .08)], toes=((-22, 0), (8, 0)), hip=(.015, .015, .882), pelvis=(0, 3), wrists=[(.02, -.185, .955), (-.05, .19, .95)], elbows=[(-.35, -1, .1), (-.7, 1, .1)], hands=[(.55, .35, -.5), (.2, -.2, -1)], thumbs=[(-.5, .3, .8), (-.6, 0, .4)], back=(4, 0, -3), head=(6, 0, 5)); s.skin = FAIR
    s.clothe(sleeve=.50, hem=-.03, collar=.55, top=.016, trouser=.64, legs=.003, soft=8, folds=1.3); s.raise_(ramp(s.hair, -.004, .01) * (s.up > .55), .007); front = lambda q: (q["rest"][:, 0] > .02) & (q["arm"] < .1); yz = lambda q: (q["rest"][:, 1], q["up"])
    s.paint(lambda q: (((q["leg"] > -.03) | (q["up"] < 0)) & (q["leg"] < .64), 0x15161a, MATTE)); s.paint(lambda q: (step(q["up"], -.06) * (1 - step(q["up"], 0)) * (q["arm"] < .1), 0xc62a35, MATTE)); s.paint(lambda q: (step(q["up"], -.03) * (1 - step(q["nape"], .55)) * (1 - step(q["arm"], .5)), 0xe9e8ea, MATTE))
    s.paint(lambda q: ((q["arm"] < .5) * (abs(q["arm"] - .17) < .022), 0x232a44, MATTE)); s.paint(lambda q: ((abs(q["arm"] - .205) < .009), 0xc9303a, MATTE)); s.paint(lambda q: (front(q) * step(q["up"], .26) * (1 - step(q["up"], .385)), 0xd23a42, MATTE))
    s.paint(lambda q: (front(q) * np.any([numeral(c, *yz(q), a, .275, .042, .092, .013) for c, a in (("7", -.05), ("8", .005))], 0), 0xf4f2f2, MATTE)); s.paint(lambda q: (front(q) * np.any([(abs(yz(q)[1] - z) < .009) & (abs(yz(q)[0]) < .075) for z in (.41, .235)], 0) * (np.modf(yz(q)[0] * 80 + 50)[0] > .3), 0x232a44, MATTE))
    s.paint(lambda q: (step(q["foot"], .5, .1), 0x1c1c1f, MATTE)); s.paint(lambda q: (step(q["foot"], .5, .1) * (np.sin(q["rest"][:, 0] * 55 + 1) > .55) * (q["rest"][:, 2] > .02), 0xb9383a, MATTE)); s.paint(lambda q: (step(q["foot"], .5, .1) * (1 - step(q["rest"][:, 2], .013)), 0xe4e2e0, MATTE)); face(s, 0x5a3b26)
    c = unit(normals(s.V, F)); top = np.argmax(s.up); hd = s.V[(s.hair > .06) & (s.up > .55)]; back = hd[np.argmin(hd @ unit(np.array([1., .1, -.9])))]; v, f = ball(back + np.array([-.012, 0, .012]), .036, (1, 1.05, .95)); s.add(v, f, 0x4e3220, "head"); return s.finish(6000, .015, printed=lambda q: front(q) & (abs(q['rest'][:, 1]) < .078) & (q['up'] > .225) & (q['up'] < .42))
SEAT = .62
def elder():
    s = Dressed({0: -.2, 1: -1.4}, hip=(.13, 0, SEAT + .085), ankles=[(.47, -.17, .09), (.52, .20, .09)], toes=((-14, 0), (16, 0)), knees=[(1, -.12, .9), (1, .16, .9)], back=(0, 27, 0), head=(3, 6, 2), wrists=[(.60, -.035, .60), (.61, .035, .61)], elbows=[(-.1, -1, -.6), (-.1, 1, -.6)], hands=[(.55, .55, -.45), (.55, -.55, -.45)], thumbs=[(.3, .1, 1), (.3, -.1, 1)], curl=(35, 45, 25), flex=9); s.skin = 0xcf9a80
    s.clothe(sleeve=.50, hem=-.10, collar=.59, top=.022, trouser=.80, legs=.014, soft=9, folds=1.7); y = lambda q: abs(q["rest"][:, 1]); opening = lambda q: (q["rest"][:, 0] > .0) & (y(q) < .035 + .09 * np.clip((q["up"] - .1) / .4, 0, 1)) & (q["arm"] < .05)
    s.raise_((s.up > -.1) * (s.arm < .5) * (s.nape < .59) * ~opening(vars(s)), .010); jaw = lambda e: ramp(-e[:, 2], .038, .05) * ramp(e[:, 0], -.085, -.06) * (e[:, 2] > -.150); beard = lambda q: jaw(q["eye"]) * (1 - np.clip(q["lips"] * 2.5, 0, 1)) * (q["nape"] > .53); s.raise_(beard(vars(s)), .010); s.lump(beard(vars(s)), .004, .008, 5)
    cap = lambda q: step(q["eye"][:, 2] - .16 * np.maximum(-q["eye"][:, 0], 0), .045, .003) * (q["up"] > .55); s.raise_(cap(vars(s)), .015); s.smooth(cap(vars(s)) * .9, 12); s.raise_(ramp(s.hair, 0, .01) * (s.up > .55) * (1 - cap(vars(s))), .006)
    s.paint(lambda q: ((q["leg"] > -.03) | (q["up"] < 0), 0x191a1e, MATTE)); s.paint(lambda q: (step(q["up"], -.10) * (1 - step(q["nape"], .59)) * (1 - step(q["arm"], .5)), 0x2a4b9c, MATTE)); shirt = lambda q: opening(q) * (q["nape"] < .575) * (q["up"] > .02)
    s.paint(lambda q: (shirt(q), 0xd9dde3, MATTE)); s.paint(lambda q: (shirt(q) * np.maximum(abs(np.modf(q["rest"][:, 1] * 22 + 20.5)[0] - .5) < .1, abs(np.modf(q["up"] * 22)[0] - .5) < .1) * .75, 0x56617c, MATTE)); s.paint(lambda q: (step(q["foot"], .5, .1), 0x202023, MATTE)); s.paint(lambda q: (step(q["hair"], .0, .006) * (q["up"] > .55), 0xd6d3cd, MATTE)); s.paint(lambda q: (q["tone"][:, 2] * .8, 0xc9c5bd, MATTE)); s.paint(lambda q: ((q["tone"][:, 0] < .55) * .8, 0x4a3a32, MATTE))
    s.paint(lambda q: (beard(q), 0xe4e1da, MATTE)); s.paint(lambda q: (cap(q), 0x17181b, MATTE)); return s.finish(7000, printed=lambda q: shirt(q) > .5, dots=.008)

# ---- people who move ---------------------------------------------------------------------------------------------------------------
REST = dict(ankles=[(-.02, -.12, .08), (.0, .12, .08)], wrists=[(.10, -.28, .90), (.10, .28, .90)], elbows=[(-1, -.5, -.1), (-1, .5, -.1)], hip=(.015, 0, .872))      # knees and elbows a little bent, the middle of what they do
def keys(p, K):
    """Smooth way through the points K = [(phase, x, y, z), ...] and round again."""
    from scipy.interpolate import CubicSpline
    K = np.array(K, float); return CubicSpline(np.append(K[:, 0], K[0, 0] + 1), np.vstack([K[:, 1:], K[:1, 1:]]), bc_type="periodic")((p - K[0, 0]) % 1 + K[0, 0])
def walk(t):
    a, toe, w = [], [], []; hip = (.015, .02 * np.sin(2 * np.pi * t), .872 + .016 * np.cos(4 * np.pi * (t - .05)))
    for i, s in enumerate((-1, 1)):
        p = (t + .5 * i) % 1
        if p < .6: x, z, q = .30 - p, .08 + .07 * ramp(p, .45, .6), -16 * (1 - ramp(p, 0, .1)) + 34 * ramp(p, .42, .6)      # one metre a step cycle
        else: u = (p - .6) / .4; x, z, q = -.30 + .60 * u * u * (3 - 2 * u), .15 - .055 * u + .05 * np.sin(np.pi * u), 34 - 50 * ramp(u, .1, .9)
        a.append((x, s * .085, z)); toe.append((s * 7, q)); k = -np.cos(2 * np.pi * (p - .02)); w.append((.05 + .20 * k, s * .255, .90 + .05 * k))
    tw = 5 * np.sin(2 * np.pi * (t + .25)); return dict(hip=hip, pelvis=(-tw, 0), back=(tw, 4, 0), ankles=a, toes=toe, wrists=w, elbows=[(-1, -.4, -.2), (-1, .4, -.2)], head=(0, 3, 0))
def skate(t, arms):
    a, toe, w = [], [], []; sway = np.sin(2 * np.pi * (t - .02))          # over the left foot in the first half
    for i, s in enumerate((-1, 1)):
        p = (t + .5 * (1 - i)) % 1; a.append(keys(p, [(0, .08, s * .06, .13), (.2, .05, s * .05, .13), (.4, -.02, s * .16, .13), (.53, -.17, s * .42, .135), (.66, -.36, s * .36, .24), (.83, -.18, s * .12, .22)])); out = np.interp(p, [0, .25, .5, .66, .85, 1], [4, 6, 34, 30, 10, 4]); toe.append((s * out, np.interp(p, [0, .5, .66, .85, 1], [0, 4, 30, 14, 0])))
        k = np.sin(2 * np.pi * (p - .28)); w.append((-.20, s * .05, .98 + .03 * i) if not arms else (.12 + .26 * k, s * (.34 + .06 * k), .98 + .10 * k))
    return dict(hip=(-.06, .075 * sway, .84), pelvis=(0, 0), back=(7 * sway * (1 if arms else .5), 24, 5 * sway), ankles=a, toes=toe, wrists=w, elbows=[(-1, -.8, .3), (-1, .8, .3)] if not arms else [(-1, -.7, -.3), (-1, .7, -.3)], hands=[(0, .9, -.3), (0, -.9, -.3)] if not arms else None, head=(0, 5, 0), flex=5)
CLIPS = {"walk": [walk(i / 16) for i in range(16)], "skate": [skate(i / 24, False) for i in range(24)], "swing": [skate(i / 24, True) for i in range(24)],
    "photo": [dict(back=(0, -2, 0), ankles=[(-.05, -.12, .08), (.09, .11, .08)], wrists=[(.33, -.075, 1.44), (.33, .075, 1.44)], elbows=[(-.2, -1, -.8), (-.2, 1, -.8)], hands=[(.3, .35, .9), (.3, -.35, .9)], thumbs=[(-.4, .8, 0), (-.4, -.8, 0)], head=(0, 2, 0))],
    "phone": [dict(back=(0, 5, 0), ankles=[(-.02, -.13, .08), (.06, .11, .08)], wrists=[(.27, -.07, 1.10), (.27, .07, 1.10)], elbows=[(-.3, -1, -.6), (-.3, 1, -.6)], hands=[(.8, .25, .35), (.8, -.25, .35)], thumbs=[(-.3, .4, .8), (-.3, -.4, .8)], head=(0, 26, 0))],
    "stand": [dict(back=(3 * np.sin(k * 6.283 / 8), 2, 1.2 * np.sin(k * 6.283 / 8)), hip=(.015, .02 * np.sin(k * 6.283 / 8), .876), ankles=[(-.03, -.13, .08), (.04, .12, .08)], wrists=[(.03, -.255, .85), (.05, .255, .85)], head=(24 * np.sin(k * 6.283 / 8), 3, 0)) for k in range(8)]}
def rigid(A, C, w):
    a, c = (w[:, None] * A).sum(0) / w.sum(), (w[:, None] * C).sum(0) / w.sum(); u, _, vt = np.linalg.svd(((A - a) * w[:, None]).T @ (C - c)); R = vt.T @ np.diag([1, 1, np.sign(np.linalg.det(vt.T @ u.T))]) @ u.T; return np.concatenate([R, (c - R @ a)[:, None]], 1)
def clips():
    """Where each bone goes from the pose the meshes are in, for every frame: rows of 15 bones, 3 by 4 numbers each."""
    A = pose(MAN, **REST)[2][used]; out, at = [], {}
    for name, L in CLIPS.items(): at[name] = [len(out), len(L)]; out += [np.stack([rigid(A, C, W[:, b] ** 2) for b in range(len(BONES))]) for C in (pose(MAN, **p)[2][used] for p in L)]
    return np.array(out, "f4"), at
def outfit(modes, hat, trousers, boots, bag=None, skates=False, tail=False, soft=1.):
    s = Dressed(modes, **REST); s.skin = SKIN; s.clothe(sleeve=.50, hem=-.09, collar=.59, top=.020 * soft, trouser=.82, legs=.013, soft=9, folds=1.4); cap = lambda q: step(q["eye"][:, 2] - .16 * np.maximum(-q["eye"][:, 0], 0), .042, .003) * (q["up"] > .55)
    s.raise_(ramp(s.hair, 0, .01) * (s.up > .55), .010); s.raise_(cap(vars(s)), .010); s.smooth(cap(vars(s)) * .8, 8); scarf = lambda q: step(q["nape"], .565) * (1 - step(q["nape"], .625)) * (q["arm"] < .02) * skates; s.raise_(scarf(vars(s)), .016)
    s.paint(lambda q: ((q["leg"] > -.03) | (q["up"] < 0), trousers, MATTE)); s.paint(lambda q: (step(q["up"], -.09) * (1 - step(q["nape"], .59)) * (1 - step(q["arm"], .5)), 0xffffff, TINT)); s.paint(lambda q: (step(q["foot"], .5, .1), boots, MATTE)); s.paint(lambda q: (step(q["hair"], 0, .006) * (q["up"] > .55), 0x4a3222, MATTE)); s.paint(lambda q: (q["tone"][:, 2] * .5, 0x4a3222, MATTE))
    s.paint(lambda q: ((q["tone"][:, 0] < .55) * .8, 0x4a3a32, MATTE)); s.paint(lambda q: (cap(q), hat, MATTE)); s.paint(lambda q: (scarf(q), hat, MATTE))
    if skates: s.paint(lambda q: (step(q["arm"], .505), 0x2b2b30, MATTE)); s.raise_(ramp(s.arm, .5, .53), .006)
    top = s.V[np.argmax(s.V[:, 2] + 9 * (s.up > .55) - .3 * abs(s.V[:, 0]))]
    if skates:
        s.add(*ball(top + np.array([-.02, 0, .02]), .032), 0xe9e4d6, "head")
        for i in (0, 1): f = s.V[s.foot * (s.side == 2 * i - 1) > .9]; m = trimesh.creation.box((.30, .006, .045)); s.add(m.vertices + [f[:, 0].mean() + .01, f[:, 1].mean(), f[:, 2].min() - .024], m.faces, 0xc4c9ce, f"foot{i}", GLOSS)
    if tail: b = s.V[s.up > .62]; b = b[np.argmin(b[:, 0])]; v, f = ball((0, 0, 0), .034, (.8, .8, 2.6)); s.add(v @ turn(Y, .25).T + b + [-.018, 0, -.06], f, 0x4a3222, "head")
    if bag is not None:
        t = (s.up > .12) & (s.up < .44) & (s.arm < 0) & (abs(s.rest[:, 1]) < .1) & (s.rest[:, 0] < 0); c = s.V[t].mean(0); m = trimesh.creation.icosphere(3); v = m.vertices; v = np.sign(v) * abs(v) ** .62; s.add(v * [.10, .145, .225] + c + [-.085, 0, .02], m.faces, bag, "torso")
        s.paint(lambda q: ((abs(abs(q["rest"][:, 1]) - .095) < .017) * (q["up"] > .16) * (q["arm"] < .05) * (q["rest"][:, 0] > -.05) * (q["nape"] < .59), bag, MATTE))
    return s.finish(3600, .02)
FOLK = {"him": lambda: outfit(MAN, 0x23303c, 0x4a463c, 0x3a2f26, 0x3c4a32), "her": lambda: outfit(WOMAN, 0xb9a88a, 0x24272d, 0x4b4038, 0x7a2f22, tail=True, soft=.8), "skater": lambda: outfit(MAN, 0x7a2024, 0x2e3138, 0x1b1a1a, skates=True), "skateress": lambda: outfit(WOMAN, 0xe2dccb, 0x2b2f45, 0xe8e5de, skates=True, tail=True, soft=.8)}
def moved(m, R): w = m["w"] / m["w"].sum(1, keepdims=True); v = np.einsum("vb,bij,vj->vi", w, R, np.concatenate([m["v"], np.ones((len(m["v"]), 1))], 1)); return v

def pack(name, arrays, meta):
    h, blob = {}, b""
    for k, a in arrays.items(): a = np.ascontiguousarray(a); blob += b"\0" * (-len(blob) % 8); h[k] = [str(a.dtype), list(a.shape), len(blob)]; blob += a.tobytes()
    j = json.dumps(dict(arrays=h, meta=meta)).encode(); j += b" " * (-(len(j) + 4) % 8); z = gzip.compress(np.uint32(len(j)).tobytes() + j + blob, 9); OUT.mkdir(exist_ok=True); (OUT / f"{name}.bin.gz").write_bytes(z); print(name, len(z) // 1000, "kB")
def packed(m, bones=False):
    o = np.argsort(-m["w"], 1)[:, :4]; ws = np.take_along_axis(m["w"], o, 1); ws = ws / ws.sum(1, keepdims=True); q = np.round(ws * 255); q[:, 0] += 255 - q.sum(1); out = dict(p=np.round(m["v"] * 8000).astype("<i2"), n=np.round(np.concatenate([m["n"], np.zeros((len(m["n"]), 1))], 1) * 127).astype("i1"), c=np.round(m["col"]).astype("u1"), i=m["f"].astype("<u2").ravel())
    if bones: out |= dict(b=o.astype("u1"), s=q.astype("u1"))
    return out
def smoothshot(V, F, view, size, scale, at, col, n):
    """look.shot with colours blended across the triangles, as the page draws them."""
    e = unit(np.array(view, float)); r = unit(np.cross(Z, e)); u = np.cross(e, r); g = np.random.default_rng(0); A = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1); t = g.choice(len(F), n, p=A / A.sum()); b = g.dirichlet([1, 1, 1], n)
    P = np.einsum("ij,ijk->ik", b, V[F[t]]) - at; C = np.einsum("ij,ijk->ik", b, col[F[t]]); N = unit(np.einsum("ij,ijk->ik", b, normals(V, F)[F[t]])); sh = .3 + .7 * np.clip(N @ unit(e * .7 + u * .6 + r * .4), 0, 1); x, y, z = (P @ r * scale + size[0] / 2).astype(int), (size[1] / 2 - P @ u * scale).astype(int), P @ e
    ok = (x >= 0) & (x < size[0]) & (y >= 0) & (y < size[1]); o = np.argsort(z[ok]); im = np.full((size[1], size[0], 3), 245, np.uint8); im[y[ok][o], x[ok][o]] = (C * sh[:, None]).clip(0, 255)[ok][o]; return im
if __name__ == "__main__":
    from look import sheet
    import look; shot = lambda V, F, e, size, sc, c, col, n: smoothshot(V, F, e, size, sc, c, col, n)
    if "top" in sys.argv or len(sys.argv) < 2:
        A, rows, meta = {}, [[], []], {}
        for name, f in (("boy", boy), ("girl", girl), ("elder", elder)):
            m = f(); print(name, len(m["v"]), len(m["f"]), "z", m["v"][:, 2].min().round(3), m["v"][:, 2].max().round(3)); A |= {f"{name}_{k}": a for k, a in packed(m).items()}; c = m["v"].mean(0); c[2] = .92 if name != "elder" else .75
            for r, e in ((0, (1, .05, .05)), (1, (.55, -1, .2))): rows[r].append(shot(m["v"], m["f"], e, (460, 760), 395, c, m["col"][:, :3], 1_500_000))
        pack("top", A, dict(seat=SEAT)); sheet(rows, Path(__file__).resolve().parents[1] / "work/flatoy/people.png")
    if "folk" in sys.argv or len(sys.argv) < 2:
        R, at = clips(); A, rows = dict(clips=R), []; ms = {k: f() for k, f in FOLK.items()}
        for k, m in ms.items(): A |= {f"{k}_{q}": a for q, a in packed(m, True).items()}; print(k, len(m["v"]), len(m["f"]))
        pack("folk", A, dict(clips=at, folk=list(ms), bones=len(BONES))); c = np.array([0, 0, .9]); see = lambda k, clip, f, e: shot(moved(ms[k], R[at[clip][0] + f]), ms[k]["f"], e, (300, 480), 240, c, np.where(ms[k]["col"][:, 3:] == TINT, [150., 60, 50], ms[k]["col"][:, :3]), 400_000)
        sheet([[see("him", "walk", f, (.3, -1, .15)) for f in (0, 3, 6, 9, 12)], [see("skater", "skate", f, (1, -.6, .15)) for f in (0, 5, 10, 14, 19)], [see("skateress", "swing", f, (.3, -1, .15)) for f in (0, 5, 10, 14, 19)], [see("her", "photo", 0, (1, -.6, .15)), see("him", "phone", 0, (1, -.6, .15)), see("her", "stand", 2, (1, -.6, .15)), see("her", "walk", 4, (-1, -.6, .15)), see("skater", "stand", 0, (1, -.2, .15))]], Path(__file__).resolve().parents[1] / "work/flatoy/folk.png")
