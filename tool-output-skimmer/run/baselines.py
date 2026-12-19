"""Model-free baselines: random, head+tail, BM25 of query against each line.

    python3 run/baselines.py data/X.jsonl.gz [--labels L.jsonl] [--split test] --out results/baselines_X.json
"""
import argparse, json, re, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load, split_of, attach, evaluate

TOK = re.compile(r"[A-Za-z0-9_]+")


def head_tail(n):
    return [-min(i, n - 1 - i) for i in range(n)]


def bm25(query, lines, k1=1.2, b=0.75):
    docs = [[t.lower() for t in TOK.findall(l)] for l in lines]
    q = set(t.lower() for t in TOK.findall(query))
    N = len(docs); avg = max(1e-9, sum(map(len, docs)) / N)
    df = {}
    for d in docs:
        for t in set(d):
            df[t] = df.get(t, 0) + 1
    out = []
    for d in docs:
        tf = {}
        for t in d:
            tf[t] = tf.get(t, 0) + 1
        sc = 0.0
        for t in q & tf.keys():
            idf = np.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5))
            sc += idf * tf[t] * (k1 + 1) / (tf[t] + k1 * (1 - b + b * len(d) / avg))
        out.append(sc)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("--labels"); ap.add_argument("--split", default="test")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    S = [s for s in load(a.data) if a.split == "all" or split_of(s["repo"]) == a.split]
    S = attach(S, a.labels) if a.labels else [{**s, "y": s["silver"]} for s in S]
    rng = np.random.default_rng(0)
    res = {"n_outputs": len(S), "labels": a.labels or "silver"}
    res["random"] = evaluate(S, [rng.random(len(s["lines"])) for s in S])
    res["head_tail"] = evaluate(S, [head_tail(len(s["lines"])) for s in S])
    res["bm25"] = evaluate(S, [bm25(s["query"], s["lines"]) for s in S])
    Path(a.out).write_text(json.dumps(res, indent=1))
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
