"""Counts and checks quoted in RESULTS.md, read back from the built files. Writes results/build.json; motion.json comes from check_motion.js in the page."""
import gzip, json, pickle, statistics as st, os
import numpy as np
from common import *
S = json.load(open(OUT / "scene.json")); B = pickle.load(open(WORK / "buildings.pkl", "rb"))
def tree_meta():
    raw = gzip.decompress((OUT / "trees.bin.gz").read_bytes()); return json.dumps(json.loads(raw[4:4 + int.from_bytes(raw[:4], "little")])["meta"])
if AREA != "bergen":
    R = dict(buildings=len(B), core_buildings=sum(b["fine"] for b in B), flat_roofed_blocks=sum(b["src"] == "levels" for b in B), parked_cars=len(S["parked"]), moored_boats_in_survey=len(S["boats"]), footpaths=len(S["walk"]), trees=dict(zip(("leafy", "spruce", "pine", "juniper"), json.loads(tree_meta())["kinds"])), spans=[dict(name=d["name"], length=d["length"], pontoons=len(d["pontoons"]), tower_top_m=max([t["top"] for t in d["pylons"]], default=None)) for d in S["spans"]], data_mb=round(sum(p.stat().st_size for p in OUT.iterdir() if p.is_file()) / 1e6, 1))
    (ROOT / "results" / f"build_{AREA}.json").write_text(json.dumps(R, indent=1, ensure_ascii=False)); print(json.dumps(R, ensure_ascii=False)); raise SystemExit
C = json.load(open(WORK / "colours.json")); F = json.load(open(WORK / "facades.json"))
# 14 samples is the threshold export.py uses for a colour
core = [b for b in B if b["fine"]]; have = lambda k: sum(C.get(b["id"], {}).get("n" + k[0], 0) >= 14 for b in core); d = [f["photo_h"] - f["survey_h"] for f in F]
R = dict(buildings=len(B), flat_roofed_blocks=sum(b["src"] == "levels" for b in B), core_buildings=len(core), core_roof_sampled=have("roof"), core_wall_sampled=have("wall"),
         gables=len(F), gable_photo_minus_survey_m=[round(x, 1) for x in d], gable_median_abs_m=round(st.median(abs(x) for x in d), 2), gable_max_abs_m=round(max(abs(x) for x in d), 1),
         bus_routes=len(S["bus"]), lamps=len(S["lamps"]), parked_cars=len(S["parked"]), moored_boats_in_survey=len(S["boats"]), footpaths=len(S["walk"]),
         data_mb=round(sum(os.path.getsize(p) for p in OUT.iterdir() if p.is_file()) / 1e6, 1), cable_pylon_m=[round(p[3] - p[2], 1) for p in S["cable"]["pylons"]])
R["core_wall_share"] = round(R["core_wall_sampled"] / len(core), 3); R["core_roof_share"] = round(R["core_roof_sampled"] / len(core), 3)
p = OUT.parent.parent / "results"; p.mkdir(exist_ok=True); (p / "build.json").write_text(json.dumps(R, indent=1)); print(json.dumps(R))
