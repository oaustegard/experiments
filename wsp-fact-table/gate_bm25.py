"""Gate 2: rerun the paper repo's BM25 solver over its released text files.

Runs INSIDE the jail (it imports bm25/bm25.py and wsp/ from the paper's repo):

    sh scripts/jail.sh -C /tmp/jail/wsp -e HF_HOME=<hf cache with ARC> -e WSP_DATA_ROOT=/tmp/jail/wsp-out \
        -- python3 <this file> /tmp/jail/wsp-out [--logits-for free,mem_assoc2]

Every file under bm25/text/ is scored with the stemmed variant (the one the paper reports) and
without, on ARC test, and compared with bm25/results.json. For runs whose name starts with one
of the --logits-for prefixes, test and validation logits of both variants are saved, so the
later arms can pair against this baseline question by question.
"""
import argparse
import json
from pathlib import Path

import sys

import numpy as np

sys.path.insert(0, str(Path.cwd()))
from bm25.bm25 import solve  # noqa: E402
from wsp import arc, free_model  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("out", type=Path)
ap.add_argument("--logits-for", default="free,mem_assoc2")
a = ap.parse_args()
prefixes = tuple(a.logits_for.split(","))
stored = json.loads(Path("bm25/results.json").read_text())
data = {s: arc.load(s) for s in ("test", "validation")}
rows = []
for f in sorted(Path("bm25/text").glob("*.txt")):
    lines = f.read_text(encoding="utf-8").splitlines()
    row = {"run": f.stem, "lines": len(lines), "stored_lines": stored[f.stem]["lines"]}
    keep = {}
    for stem, key in ((True, "bm25_stemmed_accuracy"), (False, "bm25_accuracy")):
        qs, os_, y = data["test"]
        logits = solve(lines, qs, os_, stem)
        acc = free_model.accuracy(logits, np.asarray(y))["accuracy"]
        row[key], row["stored_" + key] = acc, stored[f.stem][key]
        if f.stem.startswith(prefixes):
            keep[f"test_{'stem' if stem else 'plain'}"] = logits
            vq, vo, _ = data["validation"]
            keep[f"validation_{'stem' if stem else 'plain'}"] = solve(lines, vq, vo, stem)
    if keep:
        np.savez(a.out / f"bm25__{f.stem}.npz", **keep)
    rows.append(row)
    print(json.dumps(row), flush=True)
(a.out / "bm25_gate.json").write_text(json.dumps(rows, indent=1))
