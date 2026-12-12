"""CPU experiment: which training pairs help a rank-2 LoRA on the packed Ettin-17m embedder, and does the
dense head need to train?

    python3 run/exp.py fetch                          # BEIR SciFact and NFCorpus into out/data/
    python3 run/exp.py run --data scifact --pairs ict --head frozen --seed 0 [--steps 300] [--rank 2]

One run: train for --steps steps of in-batch-negatives InfoNCE (P pairs a step), then score nDCG@10 on the
set's test queries against the whole corpus re-embedded with the adapter. Writes results/<name>.json.

--hard   label-free batches are one random document and P - 1 of its 2P nearest neighbours in the base
         model's vectors, so the in-batch negatives are look-alikes instead of random documents
--pairs  sup    the set's own train queries with their relevant documents (stands in for written queries)
         ict    inverse cloze: one sentence of a document is the query, the rest of it the passage
         crop   two independent word spans of one document
--head   frozen the 256 -> 768 dense matrix stays the base model's (the adapter is LoRA only)
         train  LoRA and the dense matrix both train
         only   no LoRA; the dense matrix alone trains
"""
import argparse
import json
import math
import random
import re
import sys
import time
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "run"))
from model import (
    QUERY_PROMPT,
    Embedder,
    Package,
    collate,
    embed,
    encode,
    nce,
)

OUT = HERE / "out"
DATA = OUT / "data"
PKG = OUT / "e17c-t4-w8L63"
torch.set_num_threads(4)


def fetch():
    import pyarrow.parquet as pq
    from huggingface_hub import hf_hub_download
    for name in ("scifact", "nfcorpus"):
        d = DATA / name
        d.mkdir(parents=True, exist_ok=True)
        for part in ("corpus", "queries"):
            f = hf_hub_download(f"BeIR/{name}", f"{part}/{part}-00000-of-00001.parquet", repo_type="dataset")
            rows = pq.read_table(f).to_pylist()
            (d / f"{part}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
        for split in ("train", "test"):
            f = hf_hub_download(f"BeIR/{name}-qrels", f"{split}.tsv", repo_type="dataset")
            (d / f"qrels_{split}.tsv").write_text(Path(f).read_text())
        print(name, "ok")


def load(name):
    d = DATA / name
    rd = lambda f: [json.loads(l) for l in (d / f).open()]
    corpus = {r["_id"]: ((r.get("title") or "") + " " + r["text"]).strip() for r in rd("corpus.jsonl")}
    queries = {r["_id"]: r["text"] for r in rd("queries.jsonl")}
    qrels = {}
    for split in ("train", "test"):
        q = {}
        for line in (d / f"qrels_{split}.tsv").read_text().splitlines()[1:]:
            qid, did, rel = line.split("\t")
            if int(rel) > 0 and did in corpus:
                q.setdefault(qid, {})[did] = int(rel)
        qrels[split] = q
    return corpus, queries, qrels


SENT = re.compile(r"(?<=[.!?])\s+")


def ict_pair(text, rng):
    """(sentence, the document without it), or None when the document has no usable sentence."""
    sents = [s for s in SENT.split(text) if s.strip()]
    cand = [i for i, s in enumerate(sents) if 6 <= len(s.split()) <= 60]
    if len(sents) < 3 or not cand:
        return None
    i = rng.choice(cand)
    return sents[i], " ".join(sents[:i] + sents[i + 1:])


def crop_pair(text, rng):
    w = text.split()
    if len(w) < 24:
        return None
    def span(lo, hi):
        n = max(4, int(len(w) * rng.uniform(lo, hi)))
        s = rng.randrange(0, len(w) - n + 1)
        return " ".join(w[s:s + n])
    return span(0.08, 0.25), span(0.3, 0.6)


def ndcg10(scores_topk, qrel):
    dcg = sum(qrel.get(d, 0) / math.log2(i + 2) for i, d in enumerate(scores_topk))
    ideal = sum(r / math.log2(i + 2) for i, r in enumerate(sorted(qrel.values(), reverse=True)[:10]))
    return dcg / ideal if ideal else 0.0


def evaluate(model, tok, dids, dseqs, queries, qrel):
    t = time.time()
    D = embed(model, dseqs)
    qids = sorted(qrel)
    Q = embed(model, [encode(tok, queries[q], QUERY_PROMPT) for q in qids])
    top = (Q @ D.T).topk(10, dim=1).indices
    per = [ndcg10([dids[j] for j in top[i].tolist()], qrel[q]) for i, q in enumerate(qids)]
    hit = [float(any(dids[j] in qrel[q] for j in top[i].tolist())) for i, q in enumerate(qids)]
    return {"ndcg@10": float(np.mean(per)), "hit@10": float(np.mean(hit)), "n": len(qids), "secs": round(time.time() - t, 1), "per_query": [round(x, 4) for x in per]}


def run(a):
    name = a.name or f"{a.data}-{a.pairs}{'hard' if a.hard else ''}-{a.head}-r{a.rank}-s{a.seed}" + (f"-n{a.steps}" if a.steps != 300 else "") + (f"-lr{a.lr}" if a.lr != 5e-4 else "") + (f"-dense_{a.dense_from}" if a.dense_from else "")
    out = HERE / "results" / f"{name}.json"
    if out.exists() and not a.force and str(a.steps) in json.loads(out.read_text())["evals"]:   # finished
        print("exists", out)
        return
    pkg = Package(PKG)
    tok = pkg.tokenizer()
    corpus, queries, qrels = load(a.data)
    dids = sorted(corpus)
    cache = OUT / f"tok_{a.data}.json"
    if cache.exists():
        dseqs = json.loads(cache.read_text())
    else:
        dseqs = [encode(tok, corpus[d]) for d in dids]
        cache.write_text(json.dumps(dseqs))
    rng = random.Random(a.seed)
    torch.manual_seed(a.seed)
    rank = 0 if a.head == "only" else a.rank
    model = Embedder(pkg, rank=rank, train_dense=a.head in ("train", "only"), seed=a.seed)
    if a.dense_from:   # a head another run trained, loaded and kept frozen
        w = np.load(OUT / "weights" / f"{a.dense_from}.npy")
        with torch.no_grad():
            model.dense.copy_(torch.from_numpy(w[-model.dense.numel():]).reshape(model.dense.shape))
    params = [p for _, p in model.tensors()]
    res = {"args": vars(a), "trainable": sum(p.numel() for p in params), "adapter_bytes_f32": 4 * sum(p.numel() for p in params), "evals": {}, "loss": []}
    if a.pairs == "sup":
        pool = [(queries[q], corpus[d]) for q, ds in sorted(qrels["train"].items()) for d in ds]
    else:
        pool = None
    docs = [corpus[d] for d in dids]
    if a.limit_docs:   # a smaller corpus to draw label-free pairs from; evaluation still uses the whole corpus
        docs = random.Random(1234).sample(docs, a.limit_docs)
    res["pool"] = len(pool) if pool else len(docs)
    nbrs = None
    if a.hard and not pool:
        f = OUT / f"base_{a.data}.npy"
        if not f.exists():
            np.save(f, embed(Embedder(pkg, rank=0), dseqs).numpy())
        D0 = torch.from_numpy(np.load(f))
        if a.limit_docs:
            D0 = D0[[dids.index(d) for d in random.Random(1234).sample(dids, a.limit_docs)]]
            docs = [corpus[d] for d in random.Random(1234).sample(dids, a.limit_docs)]
        nbrs = (D0 @ D0.T).topk(2 * a.P + 1, dim=1).indices[:, 1:].tolist()

    def batch():
        qs, ps = [], []
        cand = None
        if nbrs:
            seed = rng.randrange(len(docs))
            cand = [seed] + rng.sample(nbrs[seed], len(nbrs[seed]))
        while len(qs) < a.P:
            if pool:
                q, p = rng.choice(pool)
            else:
                doc = docs[cand.pop(0)] if cand else rng.choice(docs)
                pr = (ict_pair if a.pairs == "ict" else crop_pair)(doc, rng)
                if not pr:
                    continue
                q, p = pr
            if p in ps:      # the same passage twice in a batch would be its own false negative
                continue
            qs.append(q)
            ps.append(p)
        return collate([encode(tok, q, QUERY_PROMPT) for q in qs] + [encode(tok, p) for p in ps])

    opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.01)
    warm = max(1, int(0.06 * a.steps))
    sched = lambda s: min(1.0, (s + 1) / warm) * max(0.0, (a.steps - s) / max(1, a.steps - warm))
    if a.eval0:
        res["evals"]["0"] = evaluate(model, tok, dids, dseqs, queries, qrels["test"])
        print(name, "step 0", {k: v for k, v in res["evals"]["0"].items() if k != "per_query"}, flush=True)
    t0 = time.time()
    for s in range(a.steps):
        for g in opt.param_groups:
            g["lr"] = a.lr * sched(s)
        ids, lens = batch()
        loss = nce(model(ids, lens), a.scale)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        opt.step()
        res["loss"].append(round(float(loss.detach()), 4))
        if (s + 1) % 25 == 0:
            print(name, f"step {s + 1}/{a.steps} loss {np.mean(res['loss'][-25:]):.4f} {(time.time() - t0) / (s + 1):.2f}s/step", flush=True)
        if (s + 1) in a.eval_at or s + 1 == a.steps:
            res["evals"][str(s + 1)] = evaluate(model, tok, dids, dseqs, queries, qrels["test"])
            print(name, f"step {s + 1}", {k: v for k, v in res["evals"][str(s + 1)].items() if k != "per_query"}, flush=True)
            out.parent.mkdir(exist_ok=True)
            out.write_text(json.dumps(res))
    res["train_secs"] = round(time.time() - t0, 1)
    if a.save:
        (OUT / "weights").mkdir(exist_ok=True)
        np.save(OUT / "weights" / f"{name}.npy", model.flat())
    out.write_text(json.dumps(res))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fetch")
    r = sub.add_parser("run")
    r.add_argument("--data", default="scifact")
    r.add_argument("--pairs", default="ict", choices=["sup", "ict", "crop"])
    r.add_argument("--head", default="frozen", choices=["frozen", "train", "only"])
    r.add_argument("--rank", type=int, default=2)
    r.add_argument("--seed", type=int, default=0)
    r.add_argument("--steps", type=int, default=300)
    r.add_argument("--P", type=int, default=32)
    r.add_argument("--lr", type=float, default=5e-4)
    r.add_argument("--scale", type=float, default=20.0)
    r.add_argument("--eval-at", type=int, nargs="*", default=[100])
    r.add_argument("--eval0", action="store_true")
    r.add_argument("--limit-docs", type=int, default=0)
    r.add_argument("--hard", action="store_true")
    r.add_argument("--save", action="store_true", help="keep the trained weights in out/weights/<name>.npy")
    r.add_argument("--dense-from", help="name of a --head train --save run whose head replaces the model's, frozen")
    r.add_argument("--name")
    r.add_argument("--force", action="store_true")
    a = ap.parse_args()
    fetch() if a.cmd == "fetch" else run(a)
