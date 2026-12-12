"""Inputs for web/bridge_scifact.js: a BEIR set as the page would see it.

    python3 run/bridge_inputs.py scifact      # out/bridge/scifact/{docs.bin, queries.bin}

docs.bin: JSON lines { id, text } (title + text), in sorted id order. queries.bin: JSON with the test
queries and their relevant document indexes, and the train queries as { query, doc } pairs
(every pair when there are at most 2,000; otherwise one relevant document per query and 2,000 queries).
"""
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "run"))
from exp import load

name = sys.argv[1] if len(sys.argv) > 1 else "scifact"
corpus, queries, qrels = load(name)
dids = sorted(corpus)
ix = {d: i for i, d in enumerate(dids)}
out = HERE / "out" / "bridge" / name
out.mkdir(parents=True, exist_ok=True)
(out / "docs.bin").write_text("".join(json.dumps({"id": d, "text": corpus[d]}) + "\n" for d in dids))
test = [{"qid": q, "query": queries[q], "rel": {str(ix[d]): r for d, r in qrels["test"][q].items()}} for q in sorted(qrels["test"])]
train = [{"query": queries[q], "doc": ix[d]} for q, ds in sorted(qrels["train"].items()) for d in ds]
if len(train) > 2000:   # NFCorpus has 110,575 pairs: one relevant document per query, 2,000 queries at most
    rng = random.Random(0)
    train = [{"query": queries[q], "doc": ix[rng.choice(sorted(ds))]} for q, ds in sorted(qrels["train"].items())]
    train = rng.sample(train, min(2000, len(train)))
(out / "queries.bin").write_text(json.dumps({"test": test, "train": train}))
print(name, len(dids), "docs", len(test), "test queries", len(train), "train pairs", (out / "docs.bin").stat().st_size, "bytes")
