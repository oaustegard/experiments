"""How much does the table set depend on the documents it was fitted to?

    python3 transfer.py samples quora-eg2          fit on a random sample, encode the whole corpus
    python3 transfer.py corpora fiqa-bge scifact-bge nfcorpus-bge      fit on one corpus, encode another; one embedding model
"""
import json
import sys
from pathlib import Path

import numpy as np
from bench import Judge, load
from codec import PcaTrellis


def put(r):
    print(json.dumps(r), flush=True)
    with open(Path(__file__).resolve().parent / "results/transfer.jsonl", "a") as f:
        f.write(json.dumps(r) + "\n")


def run(fit, X, Q, judge, B, **tag):
    c = PcaTrellis(fit, B)
    P = c.encode(X)
    put({**tag, "code_bytes": B, "fitted_on": len(fit), "encoded": len(X), **judge(c.scores(Q, P))})


if sys.argv[1] == "samples":
    for name in sys.argv[2:]:
        X, Q, rel = load(name)
        judge, order = Judge(X, Q, rel), np.random.default_rng(0).permutation(len(X))
        for n in (1000, 2000, 5000, 10000, 30000, len(X)):
            for B in (48, 96):
                run(X[order[:n]], X, Q, judge, B, data=name)
else:
    names = sys.argv[2:]
    sets = {n: load(n) for n in names}
    for to, (X, Q, rel) in sets.items():
        judge = Judge(X, Q, rel)
        for frm in names:
            for B in (48, 96):
                run(sets[frm][0], X, Q, judge, B, data=to, tables_from=frm)
