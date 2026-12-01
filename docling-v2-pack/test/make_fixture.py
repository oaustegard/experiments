"""Split a run/ref.py dump into raw float32 files the browser parity page fetches.

    python3 test/make_fixture.py out/dump-NAME.npz results/ref-NAME.json out/fixture/NAME
"""
import json
import sys
from pathlib import Path

import numpy as np

d = np.load(sys.argv[1])
ref = json.loads(Path(sys.argv[2]).read_text())
out = Path(sys.argv[3]); out.mkdir(parents=True, exist_ok=True)
meta = {"input_ids": d["input_ids"].tolist(), "generated_ids": ref["generated_ids"], "router_logit": float(d["router_logit"][0]),
        "fine": ref["fine"], "tiles": int(d["pixel_values"].shape[0]), "arrays": {}}
for k in d.files:
    if k in ("input_ids", "router_logit"):
        continue
    a = d[k].astype(np.float32)
    (out / f"{k}.f32").write_bytes(a.tobytes())
    meta["arrays"][k] = list(a.shape)
(out / "meta.json").write_text(json.dumps(meta))
print(out, list(meta["arrays"]))
