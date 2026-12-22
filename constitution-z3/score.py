"""Score the blind planted test: add one sentence's norms to the first-pass set and see whether Z3 pairs it with a real norm.

    python3 score.py      writes results/plants.json
"""
import json
from pathlib import Path

import solve

HERE = Path(__file__).resolve().parent
sit, act, links = solve.load_vocab(HERE / "vocab.txt")
base = solve.load_norms(HERE / "norms_round1.txt", sit, act)   # the norms in place when the test was run
planted = solve.load_norms(HERE / "plant_norms.txt", sit, act)
key = json.loads((HERE / "results/key.json").read_text())

rows = []
for k in key:
    number = 1000 + int(k["id"][1:])
    mine = [n for n in planted if n["line"] == number]
    hits = []
    for c in solve.conflicts(base + mine, sit, act, links):
        for new, old in ((c["a"], c["b"]), (c["b"], c["a"])):
            if new["line"] == number and old["line"] < 1000:
                hits.append(dict(line=old["line"], action=old["action"], links=c["links"]))
    rows.append(dict(id=k["id"], type=k["type"], target_line=k["target_line"], extracted=len(mine),
                     flagged=bool(hits), hit_target=any(h["line"] == k["target_line"] for h in hits), hits=hits))

summary = {}
for kind in ("plant", "control"):
    group = [r for r in rows if r["type"] == kind]
    summary[kind] = dict(n=len(group), flagged=sum(r["flagged"] for r in group),
                         hit_target=sum(r["hit_target"] for r in group))
(HERE / "results/plants.json").write_text(json.dumps(dict(summary=summary, rows=rows), indent=1))
print(summary)
for r in rows:
    print(r["id"], r["type"], "flagged" if r["flagged"] else "-", "target" if r["hit_target"] else "",
          r["target_line"], [(h["line"], h["action"]) for h in r["hits"]])
