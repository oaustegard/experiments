"""Cut a stretch of the ride's Strava streams for every shot in shots.json.

  python3 prep.py streams.json loop.json ride.json

streams.json is what the Strava tool returns for the 2026-09-09 ride at full resolution (time, location, distance,
altitude, velocity_smooth). loop.json is the file v2/prep.py reads: where the parking lot and the corner of Cedar and Beach
lie along the recording. In shots.json `at` is metres from the lot. Places past the end of the recording continue from that corner to the lot, as in v2.
ride.json holds GPS positions, so keep it outside the repository.
"""
import json, math, sys
from pathlib import Path
import numpy as np

BEFORE, AFTER = 260, 460                     # metres cut around the place where a shot starts
src, loopf, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]).resolve()
if Path(__file__).resolve().parents[2] in out.parents:
    sys.exit("ride.json contains GPS positions: write it outside the repository")
d, loop = json.loads(src.read_text()), json.loads(loopf.read_text())
S = np.array(d["distance"], float); keep = np.r_[True, np.diff(S) > 0]; S = S[keep]
get = lambda k: np.array(d[k], float)[keep]
L, A, V = get("location"), get("altitude"), get("velocity_smooth")
V = np.convolve(np.pad(V, 2, "edge"), np.ones(5) / 5, "valid")
tail = (S >= loop["corner"]) & (S <= loop["lot"] + AFTER)
a, b = L[-1], L[tail][0]; gap = math.hypot(b[0] - a[0], (b[1] - a[1]) * math.cos(math.radians(a[0]))) * 111195
assert gap < 100, gap
S = np.r_[S, S[-1] + gap + S[tail] - S[tail][0]] - loop["lot"]; L, A, V = (np.concatenate([q, q[tail]]) for q in (L, A, V))
ride = {}
for sh in json.loads((Path(sys.argv[4]) if len(sys.argv) > 4 else Path(__file__).with_name("shots.json")).read_text())["shots"]:
    k = (S >= sh["at"] - BEFORE) & (S <= sh["at"] + AFTER); g = np.arange(sh["at"] - BEFORE, min(sh["at"] + AFTER, S[-1]), 10.0)
    ride[sh["id"]] = {"points": [[*p, z] for p, z in zip(L[k].tolist(), A[k].tolist())], "d": S[k].tolist(), "grid": g.tolist(),
                      "v": np.interp(g, S[k], V[k]).round(2).tolist()}
    print(f'{sh["id"]:12s} {sh["at"]:6d} m  {k.sum():3d} samples  {np.interp(sh["at"], S, V) * 2.237:4.1f} mph  climb over next 60 m {np.interp(sh["at"] + 60, S, A) - np.interp(sh["at"], S, A):5.1f} m')
out.write_text(json.dumps(ride))
