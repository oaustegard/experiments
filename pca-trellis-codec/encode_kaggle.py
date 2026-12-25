"""Encode three BEIR corpora (FiQA, SciFact, NFCorpus) with two embedding models on Kaggle's two T4 GPUs, one model per GPU.

Writes <set>_<model>_docs.npy, <set>_<model>_queries.npy (float16, unit length), <set>_ids.json and
<set>_qrels.json (the test split) to /kaggle/working.
"""
import json
import os
import subprocess
import sys
import time

LIMIT = int(os.environ.get("LIMIT", "0"))   # 0 encodes everything; a small number is a trial run
OUT = "/kaggle/working"
MODELS = {
    "bge": ("BAAI/bge-base-en-v1.5", "Represent this sentence for searching relevant passages: ", "cls", 512, 128),
    "qwen": ("Qwen/Qwen3-Embedding-0.6B",
             "Instruct: Given a web search query, retrieve relevant passages that answer the query\nQuery:", "last", 512, 32),
}
SETS = ("scifact", "nfcorpus", "fiqa")
HF = "https://huggingface.co/datasets/BeIR"


def table(url, path):
    import pandas as pd
    if not os.path.exists(path):
        subprocess.run(["curl", "-sSL", "--fail", "-o", path, url], check=True)
    return pd.read_parquet(path) if path.endswith(".parquet") else pd.read_csv(path, sep="\t")


def data(name):
    c = table(f"{HF}/{name}/resolve/main/corpus/corpus-00000-of-00001.parquet", f"/tmp/{name}_c.parquet")
    q = table(f"{HF}/{name}/resolve/main/queries/queries-00000-of-00001.parquet", f"/tmp/{name}_q.parquet")
    r = table(f"{HF}/{name}-qrels/resolve/main/test.tsv", f"/tmp/{name}_r.tsv")
    text = [(t + " " + b).strip() if isinstance(t, str) and t else b for t, b in zip(c["title"], c["text"])]
    if LIMIT:
        text, c, q = text[:LIMIT], c[:LIMIT], q[:LIMIT]
    return text, [str(x) for x in c["_id"]], list(q["text"]), [str(x) for x in q["_id"]], r


def encode(name):
    import numpy as np
    import torch
    from transformers import AutoModel, AutoTokenizer
    repo, prompt, pool, maxlen, bs = MODELS[name]
    tok = AutoTokenizer.from_pretrained(repo)
    if pool == "last":
        tok.padding_side = "left"
    m = AutoModel.from_pretrained(repo, dtype=torch.float16).cuda().eval()
    for ds in SETS:
        docs, _, qs, _, _ = data(ds)
        for part, texts in (("queries", [prompt + t for t in qs]), ("docs", docs)):
            order = sorted(range(len(texts)), key=lambda i: -len(texts[i]))
            out, t0 = None, time.time()
            for s in range(0, len(order), bs):
                ix = order[s:s + bs]
                enc = tok([texts[i] for i in ix], padding=True, truncation=True, max_length=maxlen, return_tensors="pt").to("cuda")
                with torch.no_grad():
                    h = m(**enc).last_hidden_state
                v = h[:, 0] if pool == "cls" else h[:, -1]
                v = torch.nn.functional.normalize(v.float(), dim=1).cpu().numpy()
                if out is None:
                    out = np.zeros((len(texts), v.shape[1]), np.float16)
                out[ix] = v
                if s // bs % 100 == 0:
                    print(ds, name, part, s, len(texts), round(time.time() - t0), "s", flush=True)
            assert (np.abs(out.astype(np.float32)).sum(1) > 0).all()
            np.save(f"{OUT}/{ds}_{name}_{part}.npy", out)
            print(ds, name, part, out.shape, round(time.time() - t0), "s", flush=True)


if len(sys.argv) > 1 and sys.argv[1] in MODELS:
    encode(sys.argv[1])
else:
    for ds in SETS:
        _, ids, _, qids, r = data(ds)
        json.dump({"docs": ids, "queries": qids}, open(f"{OUT}/{ds}_ids.json", "w"))
        json.dump([[str(a), str(b), int(s)] for a, b, s in r.itertuples(index=False)], open(f"{OUT}/{ds}_qrels.json", "w"))
    me = os.path.abspath(__file__)
    ps = {n: subprocess.Popen([sys.executable, me, n], env={**os.environ, "CUDA_VISIBLE_DEVICES": str(i), "LIMIT": str(LIMIT)})
          for i, n in enumerate(MODELS)}
    codes = {n: p.wait() for n, p in ps.items()}
    print("exit codes", codes, flush=True)
    sys.exit(max(abs(c) for c in codes.values()))
