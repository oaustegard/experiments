"""How much of a label-transfer gain comes from test queries that nearly duplicate a training query?

For each test query: cosine (word TF-IDF) to its nearest training query, and whether that
neighbour shares a judged document. Scores of two saved runs are compared per bucket.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load, tokenize, save_json, HERE  # noqa: E402

BUCKETS = [(0, 0.3), (0.3, 0.5), (0.5, 0.7), (0.7, 1.01)]


def neighbours(name):
    corpus, queries, qrels = load(name)
    train = {**qrels["train"], **qrels.get("dev", {})}
    tr, te = list(train), list(qrels["test"])
    tf = TfidfVectorizer(tokenizer=tokenize, lowercase=False, token_pattern=None).fit(
        [queries[q] for q in tr + te])
    S = (tf.transform([queries[q] for q in te]) @ tf.transform([queries[q] for q in tr]).T).toarray()
    nn, mx = S.argmax(1), S.max(1)
    share = [bool({d for d, g in qrels["test"][q].items() if g > 0} &
                  {d for d, g in train[tr[nn[i]]].items() if g > 0}) for i, q in enumerate(te)]
    return te, mx, np.array(share)


def main():
    out = {}
    for name, arms in (("scifact", ("lexical", "transfer")), ("nfcorpus", ("lexical", "transfer"))):
        te, mx, share = neighbours(name)
        runs = {a: json.load(open(HERE / "results" / f"{name}_{a}.json"))["per_query"] for a in arms}
        rows = []
        for lo, hi in BUCKETS:
            m = (mx >= lo) & (mx < hi)
            qs = [q for q, k in zip(te, m) if k]
            row = {"bucket": f"[{lo},{hi})", "n": int(m.sum()),
                   "nn_shares_doc": float(share[m].mean()) if m.sum() else None}
            for a in arms:
                row[a] = float(np.mean([runs[a][q] for q in qs])) if qs else None
            rows.append(row)
        low = mx < 0.5
        qs = [q for q, k in zip(te, low) if k]
        summary = {a: float(np.mean([runs[a][q] for q in qs])) for a in arms}
        out[name] = {"buckets": rows, "below_0.5": {"n": int(low.sum()), **summary}}
        print(name)
        for r in rows:
            print("  ", r)
        print("   nn sim < 0.5:", out[name]["below_0.5"])
    save_json(out, HERE / "results" / "sibling_check.json")


if __name__ == "__main__":
    main()
