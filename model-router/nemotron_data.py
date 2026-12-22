#!/usr/bin/env python3
"""Job directory for nemotron_job.py: the state Jev saw for each turn, Jev's probabilities and the session folds.

    python3 nemotron_data.py          # writes data/nemotron_job/{job.py,turns.json}, rows in data/student order, without ids
"""
import json, shutil
from local_prompts import CRITERIA, H, QUESTION, R, SETTING, items
from student_data import fold, is_val, ratings

keep, J = {i for i, _ in items("all")}, ratings()          # items() drops every turn that looks like it holds a credential
from digest import ADVISOR  # noqa: E402

T = {t["id"]: t for t in map(json.loads, open(H / "data/turns.jsonl"))}
order = json.loads((H / "data/student/turns.json").read_text())
assert set(order) == keep
rows = []
for i, k in enumerate(order):
    t, sid, g = T[k], k.split("#")[0], J[k]
    rows.append({"i": i, "fold": fold(sid), "val": is_val(sid), "gold": [x / sum(g) for x in g],
                 "state": {"setting": SETTING, "previous_assistant_reply": ADVISOR.sub("", t["prev_final"] or "").strip()[-1500:] or None,
                           "prompt": ADVISOR.sub("", t["prompt"])[:4000]}})
d = H / "data/nemotron_job"; d.mkdir(parents=True, exist_ok=True)
(d / "turns.json").write_text(json.dumps({"spec": {"instructions": QUESTION, "criteria": {r: CRITERIA[r] for r in R}}, "turns": rows}))
shutil.copy(H / "nemotron_job.py", d / "job.py")
print(len(rows), "turns", round((d / "turns.json").stat().st_size / 1e6, 1), "MB")
