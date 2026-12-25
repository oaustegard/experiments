"""Cut the climb out of the ride's Strava streams for the renderer.

  python3 prep.py streams.json climb.json

streams.json is what the Strava tool returns for the 2026-09-09 ride at full resolution (time, location, distance,
altitude, velocity_smooth). climb.json holds GPS positions, so keep it outside the repository.
"""
import datetime, json, sys
from pathlib import Path
import numpy as np

A, B = 25300, 27700                          # metres along the activity
START = datetime.datetime(2026, 9, 9, 18, 9, 39)
src, out = Path(sys.argv[1]), Path(sys.argv[2]).resolve()
if Path(__file__).resolve().parents[2] in out.parents and "private" not in out.parts:
    sys.exit("climb.json contains GPS positions: write it outside the repository")
d = json.loads(src.read_text())
S = np.array(d["distance"], float); keep = np.r_[True, np.diff(S) > 0] & (S >= A) & (S <= B)
T = np.array(d["time"], float); V = np.array(d["velocity_smooth"], float)
V = np.convolve(np.pad(V, 2, "edge"), np.ones(5) / 5, "valid")
g = np.arange(A, B, 10.0)
out.write_text(json.dumps({
    "points": [[*p, a] for p, a, k in zip(d["location"], d["altitude"], keep) if k],
    "d": S[keep].tolist(), "grid": g.tolist(), "v": np.interp(g, S[keep], V[keep]).round(2).tolist(),
    "alt": np.interp(g, S[keep], np.array(d["altitude"])[keep]).round(1).tolist(),
    "clock": [(START - START.replace(hour=0, minute=0, second=0)).total_seconds() + t for t in np.interp(g, S[keep], T[keep]).round(1)],
}))
print(len(g), "grid points", keep.sum(), "samples")
