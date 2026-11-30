"""Gate 1: rebuild one released table model and score it on ARC, with the paper's own code.

Runs INSIDE the jail (it imports build.py / arch.py that an LLM wrote for the paper):

    sh scripts/jail.sh -C /tmp/jail/wsp -e HF_HOME=<hf cache with ARC> -e WSP_DATA_ROOT=/tmp/jail/wsp-out \
        -- python3 <this file> /tmp/jail/wsp-out opus/free5-arc_blind_K0_r1

One model per process, because every model folder ships its own `build` and `arch` modules.
The repo's harness.score_model does the same thing inside bubblewrap; bwrap is not installed
here and the jail already isolates, so this is free_model.RUNNER run in-process: encode the
questions with the repo's encoder, build(), forward() in batches of 64, repo's accuracy().
Writes <out>/<model>.npz (validation and test logits) and <out>/<model>.json (accuracies next
to the stored result.json values).
"""
import json
import os
import sys
from pathlib import Path

import numpy as np
import torch

repo = Path.cwd()
sys.path.insert(0, str(repo))
from wsp import arc, free_model  # noqa: E402

out_dir, model = Path(sys.argv[1]), sys.argv[2]
folder = repo / "models" / model
stored = json.loads((folder / "result.json").read_text())
vocab = free_model.vocab_of(folder)
ids, answers = {}, {}
for split in ("validation", "test"):
    q, o, y = arc.load(split)
    ids[split] = free_model.encode(vocab, q, o)
    answers[split] = y

os.chdir(folder)
sys.path.insert(0, str(folder))
torch.set_num_threads(4)
import arch  # noqa: E402
import build  # noqa: E402

w = build.build()
logits = {}
with torch.no_grad():
    for split, (q, o) in ids.items():
        q, o = torch.from_numpy(q), torch.from_numpy(o)
        logits[split] = torch.cat(
            [arch.forward(w, q[i:i + 64], o[i:i + 64]).float() for i in range(0, len(q), 64)]).numpy()

name = model.replace("/", "__")
np.savez(out_dir / f"{name}.npz", **logits)
res = {s: free_model.accuracy(logits[s], answers[s]) for s in logits}
report = {
    "model": model,
    "test_accuracy": res["test"]["accuracy"],
    "validation_accuracy": res["validation"]["accuracy"],
    "stored_test_accuracy": stored.get("test_accuracy"),
    "stored_validation_accuracy": (stored.get("validation") or {}).get("accuracy"),
    "n_test": res["test"]["n"],
    "answered_test": res["test"]["answered"],
}
report["test_matches_stored"] = report["test_accuracy"] == report["stored_test_accuracy"]
(out_dir / f"{name}.json").write_text(json.dumps(report, indent=1))
print(json.dumps(report))
