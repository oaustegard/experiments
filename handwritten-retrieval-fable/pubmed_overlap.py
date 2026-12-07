"""How many target documents are themselves in the PubMed sample (matched by normalised title),
and how connected the NFCorpus training relevance graph is. Writes results/overlap.json."""
import gzip, json, re, numpy as np
from common import *
norm = lambda t: " ".join(re.findall(r"[a-z0-9]+", t.lower()))
want = {}
for name in ("scifact", "nfcorpus"):
    corpus, _, _ = load(name)
    for d, r in corpus.items():
        k = norm(r["title"])
        if len(k) >= 25: want.setdefault(k, set()).add((name, d))
hit = set()
for f in sorted((DATA / "pubmed").glob("*.jsonl.gz")):
    for line in gzip.open(f, "rt"):
        k = norm(json.loads(line)["t"])
        if k in want: hit |= want[k]
out = {}
for name in ("scifact", "nfcorpus"):
    corpus, queries, qrels = load(name)
    n = sum(1 for h in hit if h[0] == name)
    out[name] = {"docs": len(corpus), "docs_in_pubmed_sample": n, "pct": round(100 * n / len(corpus), 2)}
    # connected components of the training query-document relevance graph
    parent = {}
    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x: parent[x] = parent[parent[x]]; x = parent[x]
        return x
    for q, rel in qrels["train"].items():
        for d, g in rel.items():
            if g > 0: parent[find("q" + q)] = find("d" + d)
    comp = {}
    for q in qrels["train"]: comp[find("q" + q)] = comp.get(find("q" + q), 0) + 1
    sizes = sorted(comp.values(), reverse=True)
    out[name]["train_queries"] = len(qrels["train"]); out[name]["train_components"] = len(sizes); out[name]["largest_component_queries"] = sizes[0]
save_json("overlap.json", out); print(out)
