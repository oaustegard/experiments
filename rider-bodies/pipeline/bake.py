"""Bakes a GNM body into the pose of each figure of the Bergen and moco pages, clothed, reduced and bound to that figure's own joints.

    python3 dump_poses (see README)  ->  poses.json
    python3 bake.py [road mtb ski board]  ->  ../web/data/<kind>.bin + .json

The body is posed with GNM's own skeleton and weights into the middle of the movement it will make, so the page only ever
bends it a little way from there: that keeps knees and hips from collapsing, which plain blend skinning does at large angles.
"""
import json, sys
import numpy as np
import fast_simplification, trimesh
from pathlib import Path
from scipy.optimize import fsolve
from scipy.sparse import coo_matrix, diags
from gnm import Model, unit, turn, between, basis

HERE = Path(__file__).resolve().parent
POSES = json.loads((HERE / "poses.json").read_text())
BONES = ["pelvis", "torso", "head", "upper0", "upper1", "fore0", "fore1", "hand0", "hand1", "thigh0", "thigh1", "shin0", "shin1", "foot0", "foot1"]
UPPER, FORE = .28, .25                                  # shoulder to elbow, elbow to wrist
X, Y, Z = np.eye(3)
# curl: how far the fingers are bent, in degrees at each joint. flex: the bend of the back at each of its joints. thumb: how far it turns over the palm, and its bend at each joint.
KIND = {
    "road": dict(flex=13, curl=(70, 88, 50), thumb=(15, 38), tris=6500),
    "mtb": dict(flex=9, curl=(74, 90, 55), thumb=(15, 38), tris=6500),
    "ski": dict(flex=5, curl=(74, 90, 55), thumb=(15, 38), tris=6000),
    "board": dict(flex=7, curl=(22, 28, 18), thumb=(0, 8), tris=6000),
}
MAN, WOMAN = {0: -.5, 1: -1.9}, {0: -1., 1: .35}
M = Model()
SIDE = ["right", "left"]


def frame(kind, part, i=0):
    m = np.array(POSES[kind][part][i]).reshape(4, 4)
    return m[:3, :3].T, m[3, :3]                         # columns are the axes of the part


def bone(kind, name):
    m = np.array(POSES[kind]["bones"][name]).reshape(4, 4)
    return m[:3, :3].T, m[3, :3]


def beta(modes, scale):
    b = np.zeros(352)
    for k, v in modes.items():
        b[61 + k] = v
    for k, v in scale.items():
        b[M.ids["skel_" + k]] = v
    return b


def pose(kind, modes):
    """Every vertex of the full model in the pose of `kind`, and the page's frames of the bones there."""
    K, j, par = KIND[kind], M.j, M.parent
    T, To = frame(kind, "torso")
    hip = frame(kind, "hips")[1]
    spine, face = T[:, 2], T[:, 1]
    thigh, knee = [frame(kind, "thigh", i) for i in (0, 1)], []
    shin = [frame(kind, "shin", i) for i in (0, 1)]
    S = [frame(kind, "upper", i)[1] for i in (0, 1)]
    F = [frame(kind, "fore", i) for i in (0, 1)]
    # The right half of the snowboarder's body is towards the nose of the board: his parts are listed front first, and the body faces +y.
    lat = unit(S[1] - S[0])                              # from his right shoulder to his left
    hiplat = unit(thigh[1][1] - thigh[0][1])
    _, J0 = M.shape(beta(modes, {}))
    L = lambda a, b, J=J0: np.linalg.norm(J[j[b]] - J[j[a]])
    legs = {}
    for i, s in enumerate(SIDE):
        kn = shin[i][1] + shin[i][0][:, 2] * np.linalg.norm(thigh[i][1] - shin[i][1]) * 0
        o, l = thigh[i][1], shin[i][1]
        # the knee is where the two limb axes meet
        A = np.stack([thigh[i][0][:, 2], -shin[i][0][:, 2]], 1); t, u = np.linalg.lstsq(A, l - o, rcond=None)[0]
        knee.append(o + thigh[i][0][:, 2] * t); legs[f"{s}_knee"] = t / L(f"{s}_leg", f"{s}_knee") - 1; legs[f"{s}_foot"] = u / L(f"{s}_knee", f"{s}_foot") - 1
    # the arms as body.js bends them
    wrists, elbows, Hs = [], [], []
    for i in (0, 1):
        H, grip = bone(kind, f"hand{i}"); Hs.append((H[:, 0], H[:, 1], grip)); elbows.append(bone(kind, f"fore{i}")[1])
        wrists.append(elbows[i] + bone(kind, f"fore{i}")[0][:, 2] * FORE)
        legs[f"{SIDE[i]}_elbow"] = UPPER / L(f"{SIDE[i]}_arm", f"{SIDE[i]}_elbow") - 1; legs[f"{SIDE[i]}_hand"] = FORE / L(f"{SIDE[i]}_elbow", f"{SIDE[i]}_hand") - 1
    # the back: an even bend, turned and stretched until the shoulders are where the figure has them
    mid, ax, fl = (S[0] + S[1]) / 2, -lat, np.radians(K["flex"])
    fwd = unit(np.cross(lat, spine)); B = np.stack([fwd, unit(np.cross(spine, fwd)), spine], 1)   # his forward, left and up along the spine
    yaw = np.stack([unit(np.cross(hiplat, Z)), hiplat, Z], 1)
    chain = ["hips", "spine_1", "spine_2", "spine_3"]

    def back(p, k, full=False):
        R, P = {}, {}
        pitch = lambda a: B @ turn(Y, a)
        R["hips"] = pitch(p); P["hips"] = (thigh[0][1] + thigh[1][1]) / 2 + R["hips"] @ (J0[j["hips"]] - (J0[j["left_leg"]] + J0[j["right_leg"]]) / 2)
        for n, (a, b) in enumerate(zip(chain, chain[1:])):
            R[b] = pitch(p + fl * (n + 1)); P[b] = P[a] + R[a] @ (J0[j[b]] - J0[j[a]]) * (1 + k)
        arms = (J0[j["left_arm"]] + J0[j["right_arm"]]) / 2; P["mid"] = P["spine_3"] + R["spine_3"] @ (arms - J0[j["spine_3"]]) * (1 + k * .5)
        return (R, P) if full else P["mid"]

    def miss(q):
        d = back(*q) - mid; return [d @ fwd, d @ spine]
    p, k = fsolve(miss, [-1.5 * fl, 0]); R, P = back(p, k, True)
    # A rider's pelvis turns less than his back when the shoulders are twisted against the hips.
    if kind == "board":
        Rh = np.stack([unit(np.cross(hiplat, R["hips"][:, 2])), hiplat, R["hips"][:, 2]], 1); Rh[:, 2] = np.cross(Rh[:, 0], Rh[:, 1]); R["hips"] = Rh
    sc = {n: k for n in chain[1:]} | legs
    V0, J1 = M.shape(beta(modes, sc)); J0b, _ = M.J0, None
    # Rotations and places of all 64 joints. Twist is shared out along a limb by the helper joints.
    n = len(M.names); Rw, Pw, swing = [None] * n, [None] * n, {}
    put = lambda name, r, o: (Rw.__setitem__(j[name], r), Pw.__setitem__(j[name], o))
    for a in chain:
        put(a, R[a], P[a])
    Hd, Ho = frame(kind, "head"); eyes0 = (J1[j["left_eye"]] + J1[j["right_eye"]]) / 2
    eyes = Ho + Hd @ np.array([.078, 0, -.018]); hp = eyes - Hd @ (eyes0 - J1[j["head"]])
    put("head", Hd, hp); q = R["spine_3"].T @ Hd; ang = np.arccos(np.clip((np.trace(q) - 1) / 2, -1, 1)); axn = unit(np.array([q[2, 1] - q[1, 2], q[0, 2] - q[2, 0], q[1, 0] - q[0, 1]]) + 1e-12)
    neck = P["spine_3"] + R["spine_3"] @ (J1[j["neck"]] - J1[j["spine_3"]]); put("neck", R["spine_3"] @ turn(axn, ang * .5), neck)
    for e in ("left_eye", "right_eye"):
        put(e, Hd, hp + Hd @ (J1[j[e]] - J1[j["head"]]))
    for i, s in enumerate(SIDE):
        a, e, h, c = (j[f"{s}_{q}"] for q in ("arm", "elbow", "hand", "shoulder"))
        Rc = R["spine_3"]; co = P["spine_3"] + Rc @ (J1[c] - J1[j["spine_3"]]); Rc = between(Rc @ (J1[a] - J1[c]), S[i] - co) @ Rc; put(f"{s}_shoulder", Rc, co)
        d0, f0 = unit(J1[e] - J1[a]), unit(J1[h] - J1[e]); n0 = np.cross(d0, f0); d1, f1 = unit(elbows[i] - S[i]), unit(wrists[i] - elbows[i]); n1 = np.cross(d1, f1)
        full = basis(d1, n1) @ basis(d0, n0).T; sw = between(Rc @ d0, d1) @ Rc; put(f"{s}_arm", sw, S[i]); swing[a] = (sw, full, d1, S[i], J1[a])
        el = basis(f1, n1) @ basis(f0, n0).T; put(f"{s}_elbow", el, elbows[i])
        mk, ix, pk = (J1[j[f"{s}_hand_{q}_1"]] for q in ("middle", "index", "pinky")); h0 = unit(mk - J1[h]); t0 = unit(ix - pk); hd, th, grip = Hs[i]
        Rh = basis(hd, th) @ basis(h0, t0).T; put(f"{s}_hand", Rh, wrists[i]); swing[e] = (el, between(Rh @ f0, f1) @ Rh, f1, elbows[i], J1[e])
        # fingers close about the line through the knuckles
        side = unit(np.cross(hd, th)); palm = side if i else -side; axis = np.cross(hd, palm)
        for f in ("thumb", "index", "middle", "ring", "pinky"):
            Rf, po = Rh, h
            for g in range(1, 5):
                q = j[f"{s}_hand_{f}_{g}"]; o = Pw[po] + Rw[po] @ (J1[q] - J1[po])
                if f == "thumb":
                    # the thumb lies over the palm, then bends towards the fingertips
                    to, bend = K["thumb"]
                    if g == 1:
                        Rf = turn(hd, np.radians(to) * np.sign(np.cross(hd, th) @ palm)) @ Rf
                    elif g < 4:
                        d = Rf @ unit(J1[j[f"{s}_hand_thumb_{g + 1}"]] - J1[q]); Rf = turn(unit(np.cross(d, unit(hd - th * .5 - palm * .1))), np.radians(bend)) @ Rf
                elif g < 4:
                    Rf = turn(axis, np.radians(K["curl"][g - 1])) @ Rf
                Rw[q], Pw[q] = Rf, o; po = q
        a, e, h, t = (j[f"{s}_{q}"] for q in ("leg", "knee", "foot", "toe_base"))
        d0, f0 = unit(J1[e] - J1[a]), unit(J1[h] - J1[e]); ho, kn, an = thigh[i][1], knee[i], shin[i][1]; d1, f1 = unit(kn - ho), unit(an - kn)
        n1 = np.cross(f1, d1); n1 = n1 * np.sign(n1 @ hiplat) if np.linalg.norm(n1) > .05 else hiplat                 # the hinge of the knee points to his left
        full = basis(d1, n1) @ basis(d0, Y).T; Rl = R["hips"]; sw = between(Rl @ d0, d1) @ Rl; put(f"{s}_leg", sw, ho); swing[a] = (sw, full, d1, ho, J1[a])
        sh = basis(f1, n1) @ basis(f0, Y).T; put(f"{s}_knee", sh, kn); swing[e] = (sh, sh, f1, kn, J1[e])
        if kind == "board":
            Rf = np.stack([Y, -X, Z], 1)                 # boots point across the board
        else:
            fo, _ = frame(kind, "foot", i); Rf = fo
        put(f"{s}_foot", Rf, an); put(f"{s}_toe_base", Rf, an + Rf @ (J1[t] - J1[h]))
    # skinning with the helpers
    Vp = np.zeros_like(V0); RR = []
    for q in range(M.W.shape[1]):
        c, w = M.ctrl[q], M.W[:, q]
        r, o, j0 = Rw[c], Pw[c], J1[c]
        if c in swing and (q >= 64 or c in (j["left_arm"], j["right_arm"], j["left_leg"], j["right_leg"])):
            sw, full, d, o, j0 = swing[c]; f = M.frac[q] if q >= 64 else 0
            D = full @ sw.T; a = np.arctan2(np.array([D[2, 1] - D[1, 2], D[0, 2] - D[2, 0], D[1, 0] - D[0, 1]]) @ d, np.trace(D) - 1); r = turn(d, a * f) @ sw
        RR.append(r); on = w > 0; Vp[on] += w[on, None] * ((V0[on] - j0) @ r.T + o)
    return V0, J1, Vp, dict(k=float(k), pitch=float(np.degrees(p)))


# ---- weights, clothes, reduction ------------------------------------------------------------------------------------------
def bind_weights():
    """GNM's 88 joints gathered into the bones that the pages move."""
    G = np.zeros((M.W.shape[1], len(BONES))); b = {n: i for i, n in enumerate(BONES)}
    share = {"hips": {"pelvis": 1}, "spine_1": {"pelvis": .5, "torso": .5}, "spine_2": {"pelvis": .12, "torso": .88}, "spine_3": {"torso": 1}, "neck": {"torso": .5, "head": .5}, "head": {"head": 1}, "left_eye": {"head": 1}, "right_eye": {"head": 1}}
    for q in range(G.shape[0]):
        name = M.names[M.ctrl[q]]
        if name in share:
            for k, v in share[name].items():
                G[q, b[k]] = v
            continue
        i = 0 if name.startswith("right") else 1; r = name.split("_", 1)[1]
        G[q, b["torso" if r == "shoulder" else "upper%d" % i if r == "arm" else "fore%d" % i if r == "elbow" else "hand%d" % i if r.startswith("hand") else "thigh%d" % i if r == "leg" else "shin%d" % i if r == "knee" else "foot%d" % i]] = 1
    return M.W @ G


def neighbours(F, n):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1
    return diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A


def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, F[:, k], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


ramp = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def measures(V0, J1, W):
    """For every vertex: metres down the arm, down the leg, above the hip, and inside the hairline; and its shade, lips, brows and shoe."""
    j = M.j; b = {n: i for i, n in enumerate(BONES)}; arm, leg = np.full(len(V0), -.06), np.full(len(V0), -.06)
    for i, s in enumerate(SIDE):
        for out, names, bones_ in ((arm, ("arm", "elbow", "hand"), ("upper", "fore", "hand")), (leg, ("leg", "knee", "foot"), ("thigh", "shin", "foot"))):
            a, e, h = (J1[j[f"{s}_{n}"]] for n in names); d, f = unit(e - a), unit(h - e); l = np.linalg.norm(e - a)
            t = np.where((V0 - e) @ unit(d + f) < 0, (V0 - a) @ d, l + (V0 - e) @ f); w = np.clip(sum(W[:, b[f"{q}{i}"]] for q in bones_), 0, 1)
            on = w > .001; out[on] = np.maximum(out[on], t[on] * ramp(w[on], 0, .8) - .06 * (1 - ramp(w[on], 0, .8)))
    up = V0[:, 2] - (J1[j["left_leg"]][2] + J1[j["right_leg"]][2]) / 2
    # the hairline from the side, measured from between the eyes: forehead, temple, in front of and behind the ear, nape
    p = V0 - (J1[j["left_eye"]] + J1[j["right_eye"]]) / 2; line = np.array([[.02, .2], [-.012, .068], [-.045, .035], [-.075, .012], [-.082, -.018], [-.112, -.03], [-.135, -.07], [-.3, -.085]])
    q = p[:, [0, 2]]; best = np.full(len(q), 9.); sign = np.ones(len(q))
    for u, v in zip(line, line[1:]):
        t = np.clip(((q - u) @ (v - u)) / ((v - u) @ (v - u)), 0, 1); c = u + t[:, None] * (v - u); d = np.linalg.norm(q - c, axis=1); near = d < best
        best[near] = d[near]; sign[near] = np.sign((v - u)[0] * (q - u)[near, 1] - (v - u)[1] * (q - u)[near, 0])
    hair = -sign * best; hair[(M.group["ears"] > .5)] = -.02; hair[up < .55] = -.05
    tone = np.zeros((len(V0), 4)); tone[:, 0] = 1; tone[:, 1] = np.clip(M.group["upper_lip"] + M.group["lower_lip"], 0, 1)
    br = np.clip(M.group["left_brow_region"] + M.group["right_brow_region"], 0, 1); tone[:, 2] = br * ramp(p[:, 2], .012, .018) * (1 - ramp(p[:, 2], .026, .031)); tone[:, 0] -= .8 * np.clip(M.group["irises"] + M.group["eye_exteriors"], 0, 1)
    tone[:, 3] = 0
    return np.stack([arm, leg, up, hair], 1), tone


def dress(kind, V0, J1, V, F, W, kit, tone):
    """Clothes smooth the body under them and stand off from it."""
    n = len(V); A = neighbours(F, n); arm, leg, up, _ = kit.T; b = {q: i for i, q in enumerate(BONES)}; foot = W[:, b["foot0"]] + W[:, b["foot1"]]; tone[:, 3] = ramp(foot, .35, .65)
    def smooth(V, w, k):
        w = w[:, None]
        for _ in range(k):
            V = V + w * .6 * (A @ V - V)
        return V
    body = (up < .56) & (arm < .5) & (up > -.75); w = body * 1.
    V = smooth(V, ramp(-abs(up - .03), -.2, -.08) * (leg < .22), 60)                 # shorts bridge the groin
    V = smooth(V, ramp(up, .1, .2) * (1 - ramp(up, .45, .55)) * (arm < .05), 12)
    lean = smooth(V, ramp(foot, .3, .7), 25); V = lean
    N = normals(V, F); off = np.zeros(n)
    if kind == "road":
        off += .0035 * ramp(arm, .5, .53) + .003 * (up < .57) * (arm < .2) + .006 * tone[:, 3]
    if kind == "mtb":
        off += .0035 * ramp(arm, .5, .53) + .010 * (arm < .44) * (up < .57) * (up > 0) + .017 * ramp(leg, .02, .2) * (leg < .43) + .007 * tone[:, 3]
    if kind == "ski":
        cloth = (up < .59) * (arm < .52); off += cloth * (.011 + .006 * ramp(-up, 0, .15)) + .011 * tone[:, 3] + .012 * ramp(leg, .62, .66) * (leg < 2)
        off += .004 * (arm > .5)
    if kind == "board":
        cloth = (up < .59) * (arm < .52); off += cloth * (.020 + .012 * ramp(-up, 0, .2) + .008 * ramp(up, -.1, .02) * (1 - ramp(up, .1, .3))) + .014 * tone[:, 3] + .008 * (arm > .5)
    if kind in ("ski", "board"):
        V = smooth(V, ((up < .56) & (arm < .5)) * .9, 8 if kind == "ski" else 14)
        N = normals(V, F)
        # folds: gathered at the elbows, behind the knees and above the hems
        turn_ = np.arctan2(rest[:, 1] - np.sign(rest[:, 1]) * .13, rest[:, 0]) if (rest := V0) is not None else 0
        f = lambda t, c, r, k: np.exp(-((t - c) / r) ** 2) * np.sin(t * k * .6 + 1.7 * np.sin(turn_ + c * 9) + .8 * np.sin(2 * turn_)) * (.55 + .45 * np.sin(turn_ * 1.5 + c * 20))
        size = 1 if kind == "ski" else 1.5; off += size * .0035 * (f(arm, .28, .07, 190) + f(arm, .47, .05, 230) + f(leg, .43, .09, 150) + f(leg, .7, .08, 170)) + size * .0025 * (arm < .02) * f(up, .02, .1, 140)
    V = V + N * off[:, None]
    # a flat sole
    return V


def build(kind):
    K = KIND[kind]; W = bind_weights(); shapes = []
    hidden = (M.group["upper_teeth_and_gums"] + M.group["lower_teeth_and_gums"] + M.group["tongue"] + M.group["mouth_sock"] + M.group["eye_interiors"]) > .5
    F = M.tri[~hidden[M.tri].any(1)]; used = np.unique(F); new = np.full(len(hidden), -1); new[used] = np.arange(len(used)); F = new[F]
    for modes in (MAN, WOMAN):
        V0, J1, V, info = pose(kind, modes); kit, tone = measures(V0, J1, W); V, kit, tone, w, rest = V[used], kit[used], tone[used], W[used], V0[used]
        V = dress(kind, rest, J1, V, F, w, kit, tone); shapes.append((V, normals(V, F), kit, tone, rest)); print(kind, {k: round(v, 3) for k, v in info.items()})
    V, N, kit, tone, rest = shapes[0]
    v, f = fast_simplification.simplify(V.astype(np.float32), F.astype(np.int32), target_count=K["tris"], agg=4)
    # every quantity is read from the full mesh at the nearest place on it
    tm = trimesh.Trimesh(V, F, process=False); _, _, t = trimesh.proximity.closest_point(tm, v); bc = trimesh.triangles.points_to_barycentric(V[F[t]], v); bc = np.clip(bc, 0, 1); bc /= bc.sum(1, keepdims=True)
    at = lambda a: np.einsum("ij,ijk->ik", bc, a[F[t]]); n = unit(at(N)); w = at(W[used]); o = np.argsort(-w, 1)[:, :4]; ws = np.take_along_axis(w, o, 1); ws /= ws.sum(1, keepdims=True)
    return dict(v=v, f=f, n=n, bone=o, share=ws, kit=at(kit), tone=at(tone), rest=at(rest)[:, :2], other=at(shapes[1][0]) - at(V)), (V, F)


def save(kind, m):
    out, arrays = b"", []
    def add(name, a, type_, norm=False, scale=0):
        nonlocal out
        out += b"\0" * (-len(out) % 4); a = np.asarray(a); size = 1 if a.ndim == 1 else a.shape[1]; raw = a.astype({"i8": "<i1", "u8": "<u1", "i16": "<i2", "u16": "<u2"}[type_]).tobytes(); arrays.append([name, type_, size, len(out), len(a), norm, scale]); out += raw
    four = lambda a: np.concatenate([a, np.zeros((len(a), 4 - a.shape[1]))], 1); q = 1 / 8000
    add("position", np.round(m["v"] / q), "i16", scale=q); add("other", np.round(m["other"] / q), "i16", scale=q); add("nrm", np.round(four(m["n"]) * 127), "i8", True); add("bone", m["bone"], "u8"); add("share", np.round(m["share"] * 255), "u8", True)
    add("kit", np.round(np.clip(m["kit"], -1, 1) * 32767), "i16", True); add("tone", np.round(np.clip(m["tone"], 0, 1) * 255), "u8", True); add("rest", np.round(np.clip(m["rest"], -1, 1) * 32767), "i16", True); add("index", m["f"].ravel(), "u16")
    d = HERE.parent / "web/data"; d.mkdir(exist_ok=True); (d / f"{kind}.bin").write_bytes(out); (d / f"{kind}.json").write_text(json.dumps(dict(arrays=arrays, tris=len(m["f"]), bind=[POSES[kind]["bones"][b] for b in BONES])))
    import gzip; print(kind, len(m["v"]), "vertices", len(m["f"]), "triangles", len(out), "bytes", len(gzip.compress(out)), "gzipped")


if __name__ == "__main__":
    from look import shot, sheet
    rows = [[], []]
    for kind in sys.argv[1:] or KIND:
        m, _ = build(kind); save(kind, m); c = m["v"].mean(0); c[2] = .95; k = m["kit"]; col = np.full((len(k), 3), 200.); col[k[:, 0] > .2] = 170, 120, 90; col[k[:, 1] > .3] = 120, 150, 190; col[k[:, 3] > 0] = 60, 40, 30; col[k[:, 0] > .515] = 60, 60, 60; col[m["tone"][:, 3] > .5] = 90, 90, 90
        rows[0].append(shot(m["v"], m["f"], (0, -1, .1), (420, 620), 330, c, col)); rows[1].append(shot(m["v"], m["f"], (1, -.6, .25), (420, 620), 330, c, col))
    (HERE / ".work").mkdir(exist_ok=True); sheet(rows, HERE / ".work/preview.png")
