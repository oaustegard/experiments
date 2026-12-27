"""Styles and colours of the buildings. Nobody has recorded them here, so a steady mix of what is built in and around Washington: brick, painted brick, siding."""
import pickle
import numpy as np, shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from common import *
from region import WIDE

def split(a): return np.frombuffer(np.ascontiguousarray(a).tobytes(), "u1").reshape(-1, a.dtype.itemsize).T.copy()       # byte planes: high bytes compress well on their own
CHURCH = ("church", "cathedral", "chapel", "religious", "temple", "synagogue", "mosque")
ROOMS = ("school", "kindergarten", "college", "university", "hospital", "library", "civic", "public", "government", "office", "hotel", "dormitory", "apartments", "residential", "terrace", "house", "detached", "fire_station")       # low or not, these have rows of windows
HOME = ("house", "detached", "residential", "terrace", "semidetached_house", "yes", "bungalow", "static_caravan")
def style(b):
    """0 house, 1 older or smaller block, 2 modern block with bands of windows, 3 hall, 4 church, 5 shed or garage."""
    t = b["tags"]; k = t.get("building", "yes"); a = t.get("whole", b["poly"].area); h = b["zt"] - b["zb"]
    if k in CHURCH: return 4
    if monument(b): return 3
    if k in ("garage", "garages", "shed", "carport", "hut", "roof", "service", "outbuilding", "shelter", "guardhouse") or a < 28: return 5
    if k in ("industrial", "warehouse", "hangar", "barn", "stable", "greenhouse", "farm_auxiliary") or a > 1500 and h < 9 and not (k in ROOMS or "School" in t.get("name", "")): return 3
    flat = b["slope"] < .06
    if flat and (a > 260 and h > 11 or h > 20): return 2
    if a < 420 and h < 15 and (k in HOME or k in ("apartments", "retail", "commercial")): return 0
    return 1
def monument(b): return any(w in b["tags"].get("name", "") for w in ("Lincoln Memorial", "Jefferson Memorial", "Washington Monument"))
def federal(b): x, y = b["poly"].centroid.coords[0]; return x > 15800 and y < -17900 and b["poly"].area > 2000 and b["tags"].get("building", "yes") in ("yes", "office", "government", "public", "museum")     # Foggy Bottom to the Mall
NAMED = dict(white=(.78, .77, .74), red=(.42, .07, .05), brown=(.22, .12, .08), yellow=(.66, .45, .14), grey=(.36, .36, .36), gray=(.36, .36, .36), black=(.04, .04, .045), blue=(.13, .22, .38), green=(.17, .28, .16), beige=(.6, .52, .4), orange=(.6, .25, .08), silver=(.5, .5, .52), tan=(.55, .42, .27), maroon=(.23, .04, .04), slate=(.09, .1, .12))
def named(s):
    if not s: return None
    s = s.lower().replace("_", "").replace("-", "")
    if s.startswith("#") and len(s) == 7:
        try: v = np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255
        except ValueError: return None
        return tuple(np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4))
    return NAMED.get(s)
# linear reflectance and share
TONES = dict(brick=(.27, .1, .065), darkbrick=(.17, .07, .05), tanbrick=(.42, .29, .19), white=(.72, .71, .67), cream=(.62, .54, .4), beige=(.5, .42, .31), grey=(.33, .34, .34), blue=(.2, .27, .34), sage=(.27, .32, .23), yellow=(.62, .5, .27), stone=(.38, .35, .3), concrete=(.44, .43, .4), glass=(.2, .24, .27), limestone=(.6, .56, .47), metal=(.42, .45, .47), barnred=(.26, .045, .03), wood=(.24, .17, .11), charcoal=(.09, .09, .1))
MIX = dict(house=dict(brick=31, darkbrick=7, tanbrick=4, white=22, cream=9, beige=8, grey=8, blue=3, sage=2, yellow=2, stone=3, charcoal=1), row=dict(brick=44, darkbrick=14, tanbrick=8, white=11, cream=7, grey=7, blue=3, sage=2, yellow=4), block=dict(brick=30, darkbrick=8, tanbrick=16, concrete=16, limestone=14, stone=6, white=6, beige=4), tower=dict(concrete=26, glass=26, tanbrick=16, brick=12, limestone=14, white=6), works=dict(metal=34, concrete=30, tanbrick=16, white=12, brick=8), barn=dict(barnred=36, white=26, wood=22, metal=16), church=dict(brick=40, stone=26, limestone=16, white=18))
def run():
    B, at = [], []
    for p in sorted((WORK / "cells").glob("*.pkl")):
        for k, b in enumerate(pickle.load(open(p, "rb"))["bld"]): B.append({q: b[q] for q in ("tags", "poly", "zt", "zb", "slope")}); at.append((p.stem, k))
    n = len(B); print(n, "buildings", flush=True); c = np.array([b["poly"].centroid.coords[0] for b in B]); st = np.array([style(b) for b in B]); one = {}
    for i, b in enumerate(B): one.setdefault(b["tags"].get("of", i), []).append(i)       # the pieces of a building (annarbor/pipeline/levels.py) are of one kind: that of the highest large piece
    for v in one.values():
        if len(v) > 1: big = max(B[i]["poly"].area for i in v); st[v] = st[max((i for i in v if B[i]["poly"].area > .3 * big), key=lambda i: B[i]["zt"])]
    area = np.array([b["poly"].area for b in B]); rng = np.random.default_rng(11); wall, roof = np.zeros((n, 3)), np.zeros((n, 3)); s2 = np.load(RAW / "s2.npy", mmap_mode="r"); K = [b["tags"].get("building", "yes") for b in B]
    kind = np.where(st == 4, "church", np.where(st == 2, "tower", np.where(st == 3, "works", np.where(st == 1, "block", "house")))).astype(object); kind[[k in ("barn", "stable", "farm_auxiliary") for k in K]] = "barn"
    # houses that touch each other are rows; all houses of a row built as one share their colour half of the time
    ids = np.nonzero(st == 0)[0]; T = shapely.STRtree([B[i]["poly"].buffer(.6) for i in ids]); a, b = T.query([B[i]["poly"] for i in ids], predicate="intersects"); lab = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(ids),) * 2))[1] if len(ids) else np.zeros(0, int); many = np.bincount(lab, minlength=1)[lab] > 2 if len(ids) else np.zeros(0, bool); kind[ids[many]] = "row"
    u = rng.random(n)
    for k, m in MIX.items(): q = np.nonzero(kind == k)[0]; w = np.array(list(m.values()), float); wall[q] = np.array([TONES[t] for t in m])[np.searchsorted(np.cumsum(w / w.sum()), u[q]).clip(0, len(w) - 1)] * rng.uniform(.88, 1.1, (len(q), 1))
    first = {}; same = rng.random(lab.max() + 1 if len(lab) else 0) < .5
    for i, l, m in zip(ids, lab, many):
        if m and same[l]: wall[i] = wall[first.setdefault(l, i)]
    for v in one.values(): wall[v] = wall[v[0]]
    # a garage or a shed takes the colour of the house it stands by
    small = st == 5; own = np.nonzero(~small)[0]
    if small.any() and len(own): d, k = cKDTree(c[own]).query(c[small], distance_upper_bound=45); m = np.isfinite(d) & (rng.random(len(d)) < .7); wall[np.nonzero(small)[0][m]] = wall[own[k[m]]]; wall[np.nonzero(small)[0][~m]] = TONES["beige"]
    # roofs: shingles in greys and browns, slate, standing metal; the flat ones light or dark; the big ones as the satellite sees them
    pit = np.array([b["slope"] > .12 for b in B]); S = np.array([(.105, .1, .095), (.075, .075, .08), (.14, .11, .085), (.11, .08, .06), (.17, .165, .155), (.2, .07, .045)]); roof[:] = S[rng.choice(len(S), n, p=[.32, .26, .17, .12, .1, .03])]; roof[~pit] = np.array([(.5, .5, .48), (.2, .2, .2), (.33, .32, .3)])[rng.choice(3, (~pit).sum(), p=[.45, .2, .35])]; roof *= rng.uniform(.82, 1.18, (n, 1))
    for i in np.nonzero(area > 700)[0]:
        x0, y0, x1, y1 = B[i]["poly"].bounds; X, Y = np.meshgrid(np.arange(np.floor(x0 / 10) * 10 + 5, x1, 10), np.arange(np.floor(y0 / 10) * 10 + 5, y1, 10)); g = B[i]["poly"].buffer(-6); k = shapely.contains_xy(g, X, Y)
        if k.sum() >= 2: roof[i] = np.median(s2[((WIDE[3] - Y[k]) / 10).astype(int), ((X[k] - WIDE[0]) / 10).astype(int), :3], axis=0) / 1e4 * .95
    for i, b in enumerate(B):
        if monument(b): wall[i], roof[i] = TONES["white"], TONES["limestone"]
        elif federal(b): wall[i] = TONES["limestone"]
        v, r = named(b["tags"].get("building:colour")), named(b["tags"].get("roof:colour"))
        if v is not None: wall[i] = v
        if r is not None: roof[i] = r
    wall, roof = np.clip(wall, .02, .82), np.clip(roof, .015, .6); R = {}
    for (f, k), s, w, r in zip(at, st, wall, roof): R.setdefault(f, []).append((int(s), np.round(np.sqrt(w) * 255).astype(int), np.round(np.sqrt(r) * 255).astype(int)))
    pickle.dump(R, open(WORK / "paint.pkl", "wb")); print("styles", np.bincount(st).tolist(), {k: int((kind == k).sum()) for k in MIX})
