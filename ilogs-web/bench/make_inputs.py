#!/usr/bin/env python3
"""Write the inputs of bench/bridge_job.js from the golden dump.

usage: python3 bench/make_inputs.py GOLDEN_DIR OUT_DIR SHA [--scen A,B,C]

OUT_DIR gets cfg.json (sha, scenario metadata, bench shapes) and, per scenario S, S_tok.npy, S_rslot.npy, S_rpos.npy
and S_x.npy (x_final, i32 [rows * 1024]); with ref/dump_head.py's output also S_key.npy and S_m1.npy. Submit with
  gpu_bridge.py submit bench/bridge_job.js --input cfg=@"$(cat OUT/cfg.json)" --input A_tok=OUT/A_tok.npy ...
"""
import json
import sys
from pathlib import Path

import numpy as np

DT = {"I8": np.int8, "I32": np.int32, "I64": np.int64}
BENCH = [[1, 1, 512], [16, 1, 256], [64, 1, 128], [8, 8, 1088], [32, 8, 1088], [16, 16, 1088]]
PROFILE_ROWS = [1, 16, 64, 256]


def read_tensor(golden, idx, name):
    t = idx["tensors"][name]
    with open(golden / t["file"], "rb") as f:   # offsets in index.json are absolute file positions
        f.seek(t["offset"])
        return np.frombuffer(f.read(t["nbytes"]), DT[t["dtype"]]).reshape(t["shape"])


def main(argv):
    if len(argv) < 4:
        print(__doc__)
        return 2
    golden, out, sha = Path(argv[1]), Path(argv[2]), argv[3]
    scen = argv[argv.index("--scen") + 1].split(",") if "--scen" in argv else ["A", "B", "C"]
    idx = json.loads((golden / "index.json").read_text())
    out.mkdir(parents=True, exist_ok=True)
    cfg = {"sha": sha, "maxRows": 256, "bench": BENCH, "profileRows": PROFILE_ROWS, "scen": {}}
    for sc in scen:
        m = idx["scenarios"][sc]
        cfg["scen"][sc] = {k: m[k] for k in ("slots", "S", "E", "steps", "step_offsets", "resets")}
        for k in ("tok", "rslot", "rpos"):
            np.save(out / f"{sc}_{k}.npy", read_tensor(golden, idx, f"{sc}/rows/{k}").astype(np.int32).reshape(-1))
        x = read_tensor(golden, idx, f"{sc}/rows/x_final")
        assert x.dtype == np.int32 or (np.abs(x) < 2**31).all()
        np.save(out / f"{sc}_x.npy", x.astype(np.int32).reshape(-1))
        if f"{sc}/head/m1" in idx["tensors"]:
            np.save(out / f"{sc}_key.npy", read_tensor(golden, idx, f"{sc}/head/m1_key").astype(np.int32))
            np.save(out / f"{sc}_m1.npy", read_tensor(golden, idx, f"{sc}/head/m1")[:, 1:].astype(np.int32).reshape(-1))
    (out / "cfg.json").write_text(json.dumps(cfg))
    print(f"wrote {out}: scenarios {scen}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
