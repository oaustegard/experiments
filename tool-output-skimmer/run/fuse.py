"""z-score fusion of two score files per output: python3 run/fuse.py A.jsonl.gz B.jsonl.gz OUT.jsonl.gz [wB=0.5]"""
import gzip, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load
A = {r["id"]: np.array(r["scores"], float) for r in load(sys.argv[1])}
B = {r["id"]: np.array(r["scores"], float) for r in load(sys.argv[2])}
w = float(sys.argv[4]) if len(sys.argv) > 4 else 0.5
z = lambda v: (v - v.mean()) / (v.std() + 1e-9)
with gzip.open(sys.argv[3], "wt") as f:
    for i in A:
        if i in B:
            f.write(json.dumps({"id": i, "scores": ((1 - w) * z(A[i]) + w * z(B[i])).round(4).tolist()}) + "\n")
