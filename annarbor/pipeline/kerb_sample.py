"""Kerbs checked by eye: places on the edges of roads, drawn at random from the finished outlines, shown on the city's photo without saying what the outlines have there.

  AREA=annarbor python3 kerb_sample.py draw FOLDER [seed]     sheets of 24 places in FOLDER, a red dot on the edge in the middle of each, with what the outlines say kept apart in truth.json
  AREA=annarbor python3 kerb_sample.py score FOLDER           compares FOLDER/seen.json, {"0": "kerb", "1": "none", "2": "?", ...}, and FOLDER/off.json, the places whose dot is not on the edge; results/kerbs-check.json"""
import json, sys, urllib.parse, urllib.request
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
from edges import *
from streets import AERIALS
N, SIDE, H = 48, 300, 7.5
def pieces(k):
    """The steps along the edges of the streets of a block: middle, length and whether there is a kerb. Edges of car parks and drives do not count."""
    D, _ = unpack((MADE / f"{k}.bin.gz").read_bytes()); i, j = map(int, k.split("_")); P = np.cumsum(join(D["p"]).reshape(2, -1).astype(int), axis=1).T / 32 + [i * C + HALF, j * C + HALF]; e = np.unpackbits(D["e"])[:len(P)]; last = np.zeros(len(P), bool); last[np.cumsum(D["n"].astype(int)) - 1] = True; car = np.repeat(D["k"] == 0, D["n"]); q = np.nonzero(car & ~last)[0]
    a, b = P[q], P[q + 1]; m = (a + b) / 2; road = made(i, j)["road"].boundary; shapely.prepare(road); on = shapely.dwithin(road, shapely.points(m), .3); return a[on], b[on], e[q][on]
def draw(out, seed=7):
    out.mkdir(parents=True, exist_ok=True); lots = shapely.union_all([g.buffer(12) for _, g in pickle.load(open(RAW / "lots.pkl", "rb"))]); shapely.prepare(lots); rng = np.random.default_rng(seed); K = sorted(source()); A, B, E = map(np.concatenate, zip(*map(pieces, K))); w = np.hypot(*(B - A).T); T, S = [], []
    for n in rng.choice(len(w), 400, p=w / w.sum()):
        p = A[n] + (B[n] - A[n]) * rng.random()
        if len(T) == N: break
        if not shapely.contains_xy(lots, *p): continue       # outside the city, where neither lots nor lines are known
        q = dict(bbox=f"{p[0] - H + ORIGIN[0]},{p[1] - H + ORIGIN[1]},{p[0] + H + ORIGIN[0]},{p[1] + H + ORIGIN[1]}", bboxSR=EPSG, imageSR=EPSG, size=f"{SIDE},{SIDE}", format="png", f="image"); im = cv2.imdecode(np.frombuffer(urllib.request.urlopen(urllib.request.Request(AERIALS + "2026Color/MapServer/export?" + urllib.parse.urlencode(q), headers={"User-Agent": "geodata-fetch/1.0"}), timeout=90).read(), "u1"), 1)
        cv2.circle(im, (SIDE // 2, SIDE // 2), 3, (0, 0, 255), -1, cv2.LINE_AA); cv2.putText(im, str(len(T)), (6, 24), 0, .8, (0, 0, 0), 4); cv2.putText(im, str(len(T)), (6, 24), 0, .8, (255, 255, 255), 2); cv2.rectangle(im, (0, 0), (SIDE - 1, SIDE - 1), (0, 0, 0), 1); T.append(dict(x=round(float(p[0]), 1), y=round(float(p[1]), 1), kerb=int(E[n]))); S.append(im)
    for s in range(0, N, 24): cv2.imwrite(str(out / f"sheet{s // 24}.png"), np.vstack([np.hstack(S[r:r + 6]) for r in range(s, s + 24, 6)]))
    (out / "truth.json").write_text(json.dumps(T)); print(len(T), "places")
def score(out):
    T, S, O = [json.loads((out / f"{n}.json").read_text()) for n in ("truth", "seen", "off")]; q = lambda a, b: sum(1 for i, t in enumerate(T) if t["kerb"] == a and S[str(i)] == b); R = dict(places=len(T), judged=sum(v != "?" for v in S.values()), kerb_in_both=q(1, "kerb"), none_in_both=q(0, "none"), kerb_only_in_the_outlines=q(1, "none"), kerb_only_in_the_photo=q(0, "kerb"), dot_off_the_edge=len(O), list=[t | dict(seen=S[str(i)], off=i in O) for i, t in enumerate(T)])
    R["agree"] = R["kerb_in_both"] + R["none_in_both"]; (ROOT / "results" / "kerbs-check.json").write_text(json.dumps(R, indent=1) + "\n"); print({k: v for k, v in R.items() if k != "list"})
if __name__ == "__main__": cmd, out, *a = sys.argv[1:]; draw(Path(out), *map(int, a)) if cmd == "draw" else score(Path(out))
