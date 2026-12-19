"""Zero-shot arms: SparseUp v2 line scoring and an Ettin attention probe (Sentinel-style).

    python3 run/arms_zeroshot.py sparseup --ids IDS.txt --out out/scores_sparseup.jsonl.gz [--max-tokens 1536]
    python3 run/arms_zeroshot.py attn-feats --ids IDS.txt --out out/attn_feats_X.jsonl.gz   # per-line 28-d features
    python3 run/arms_zeroshot.py attn-fit --train FEATS --labels L.jsonl --test FEATS --out out/scores_attn.jsonl.gz

SparseUp: query encoded as a query; the whole tool output encoded once as a document; a line's vector is the
max, per vocabulary dimension, over the top-12 expansions of its token positions; score = dot(query, line).
Attention probe: stock Ettin-17m reads [CLS] query [SEP] lines; for every layer x head the mean attention from
query tokens to a line's tokens, z-scored within the output; logistic regression over the 28 features.
"""
import argparse, bisect, gzip, json, sys, time
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "sparseup-static-query" / "run"))
from common import load


def get(data, ids_file):
    S = {s["id"]: s for s in load(data)}
    return [S[i] for i in Path(ids_file).read_text().split() if i in S]


def sparseup(a):
    import torch
    from su_job import SU
    torch.set_num_threads(a.threads)
    su = SU(device="cpu")
    out, t0 = [], time.time()
    for n, s in enumerate(get(a.data, a.ids)):
        q = su.encode([s["query"][-700:]], "query", max_length=128)
        qd = np.zeros(su.V, dtype=np.float32); qd[q.indices] = q.data
        text = "\n".join(l[:300] for l in s["lines"])
        starts = np.cumsum([0] + [len(l[:300]) + 1 for l in s["lines"]])
        prefix = su.cfg["document_prefix"]
        t = (" " + text) if su.cfg.get("add_prefix_space") and not text.startswith(" ") else text
        shift = len(prefix) + (len(t) - len(text))
        enc = su.tok(prefix + t, truncation=True, max_length=a.max_tokens, return_offsets_mapping=True,
                     return_special_tokens_mask=True)
        pool = [int(not (prefix and o[0] < len(prefix) and not sp)) for o, sp in zip(enc["offset_mapping"], enc["special_tokens_mask"])]
        vals, f, _, _ = su.rows([enc["input_ids"]], [pool])
        vals, f = vals[0].numpy(), f[0].numpy()
        sc = np.zeros(len(s["lines"]))
        best = [dict() for _ in s["lines"]]
        for p, (o, sp) in enumerate(zip(enc["offset_mapping"], enc["special_tokens_mask"])):
            if sp or o[1] == o[0]:
                continue
            li = bisect.bisect_right(starts, max(0, o[0] - shift)) - 1
            if li >= len(best):
                continue
            for v, d in zip(vals[p], f[p]):
                if v > best[li].get(int(d), 0):
                    best[li][int(d)] = float(v)
        for li, b in enumerate(best):
            sc[li] = sum(qd[d] * v for d, v in b.items())
        out.append({"id": s["id"], "scores": [round(float(x), 4) for x in sc]})
        if n % 50 == 0:
            print(n, f"{time.time()-t0:.0f}s", flush=True)
    with gzip.open(a.out, "wt") as fo:
        for r in out:
            fo.write(json.dumps(r) + "\n")


def attn_feats(a):
    import torch
    from transformers import AutoModel, AutoTokenizer
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from train import windows
    torch.set_num_threads(a.threads)
    name = "jhu-clsp/ettin-encoder-17m"
    tok = AutoTokenizer.from_pretrained(name)
    m = AutoModel.from_pretrained(name, attn_implementation="eager").eval()
    out = []
    for n, s in enumerate(get(a.data, a.ids)):
        feats = np.zeros((len(s["lines"]), 28), dtype=np.float32)
        for ids, spans, idx in windows(s, tok, 1024):
            q_end = ids.index(tok.sep_token_id) if tok.sep_token_id in ids else 1
            with torch.no_grad():
                att = m(input_ids=torch.tensor([ids]), output_attentions=True).attentions   # 7 x [1,H,L,L]
            A = torch.stack([x[0] for x in att])            # [layers, heads, L, L]
            qa = A[:, :, 1:q_end, :].mean(2)                # attention from query tokens: [layers, heads, L]
            for (st, en), i in zip(spans, idx):
                feats[i] = qa[:, :, st:en].mean(-1).reshape(-1).numpy()
        z = (feats - feats.mean(0)) / (feats.std(0) + 1e-6)
        out.append({"id": s["id"], "feats": z.round(3).tolist()})
        if n % 50 == 0:
            print(n, flush=True)
    with gzip.open(a.out, "wt") as fo:
        for r in out:
            fo.write(json.dumps(r) + "\n")


def attn_fit(a):
    from sklearn.linear_model import LogisticRegression
    L = {r["id"]: r["needed"] for r in load(a.labels)}
    X, y = [], []
    for r in load(a.train):
        if r["id"] in L and len(L[r["id"]]) == len(r["feats"]):
            X += r["feats"]; y += L[r["id"]]
    clf = LogisticRegression(C=1.0, max_iter=2000, class_weight="balanced").fit(np.array(X), np.array(y))
    with gzip.open(a.out, "wt") as fo:
        for r in load(a.test):
            fo.write(json.dumps({"id": r["id"], "scores": clf.decision_function(np.array(r["feats"])).round(4).tolist()}) + "\n")
    print("fit on", len(y), "lines, pos rate", np.mean(y))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("mode")
    ap.add_argument("--data", default="data/rg0.jsonl.gz"); ap.add_argument("--ids"); ap.add_argument("--out")
    ap.add_argument("--max-tokens", type=int, default=1536); ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--train"); ap.add_argument("--test"); ap.add_argument("--labels")
    a = ap.parse_args()
    {"sparseup": sparseup, "attn-feats": attn_feats, "attn-fit": attn_fit}[a.mode](a)
