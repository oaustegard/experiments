"""Kaggle job (T4 x2, internet on): encode BEIR SciFact and NFCorpus with
perplexity-ai/pplx-embed-v2-late-0.6b, one corpus per GPU, in float32.

Settings are pplx-embed-v2-quant/encode.py's (the model card's): sentence-transformers
MultiVectorEncoder, "[Q] " / "[D] " prompts, query_length 1024, document_length 4096, no
query expansion, document-side punctuation skiplist, unit-norm tokens. float32 so the
unpooled float score can be checked against the CPU encode of 2026-10-10 (SciFact 0.7802).

Documents are stored UNPOOLED; bench.py applies every pooling setting afterwards.

Each worker writes, under /kaggle/working/<corpus>/:
  tokens.npy (n_tokens, 128) float32, offsets.npy (n_docs+1,) int64,
  q_tokens.npy, q_offsets.npy, doc_ids.json, query_ids.json, qrels.json, meta.json
and checkpoints every CHUNK documents under <corpus>/chunks/ (removed once the corpus is
assembled), so a failed run still returns what it encoded.

LIMIT > 0 (the pilot) encodes only the LIMIT shortest and LIMIT longest documents of each
corpus and the first 32 queries, through every stage to the final write.
"""
import os
import subprocess
import sys
import time

LIMIT = int(os.environ.get("LIMIT", "__LIMIT__"))
OUT = "/kaggle/working" if os.path.isdir("/kaggle") else "/tmp/pplxjob"
WORK = "/kaggle/tmp" if os.path.isdir("/kaggle") else "/tmp/pplxjob-src"
CORPORA = ["scifact", "nfcorpus"]

WORKER = r'''
import json, os, shutil, sys, time
import numpy as np
import torch

MODEL = "perplexity-ai/pplx-embed-v2-late-0.6b"
HF = {"scifact": "BeIR/scifact", "nfcorpus": "BeIR/nfcorpus"}
TOKENS_PER_BATCH = 16384      # padded document tokens per forward pass
CHUNK = 500                   # documents per checkpoint file


def load_corpus(name):
    from datasets import load_dataset
    hf = HF[name]
    corpus = load_dataset(hf, "corpus", split="corpus")
    queries = load_dataset(hf, "queries", split="queries")
    qrels_ds = load_dataset(hf + "-qrels", split="test")
    qrels = {}
    for r in qrels_ds:
        if int(r["score"]) > 0:
            qrels.setdefault(str(r["query-id"]), {})[str(r["corpus-id"])] = int(r["score"])
    qmap = {str(r["_id"]): r["text"] for r in queries}
    qids = [q for q in qrels if q in qmap]
    docs = [(r["title"] + " " + r["text"]).strip() for r in corpus]
    dids = [str(r["_id"]) for r in corpus]
    return docs, dids, [qmap[q] for q in qids], qids, {q: qrels[q] for q in qids}


def to_np(x):
    return [e.float().cpu().numpy() if torch.is_tensor(e) else np.asarray(e, dtype=np.float32) for e in x]


def flatten(embs):
    lens = [len(e) for e in embs]
    return (np.concatenate(embs).astype(np.float32),
            np.concatenate([[0], np.cumsum(lens)]).astype(np.int64))


def encode_docs(m, texts):
    """Encode one batch; on CUDA OOM split it in half and retry."""
    try:
        with torch.inference_mode():
            return to_np(m.encode_document(texts, batch_size=len(texts), show_progress_bar=False))
    except torch.OutOfMemoryError:
        torch.cuda.empty_cache()
        if len(texts) == 1:
            raise
        h = len(texts) // 2
        print(f"[{TAG}] OOM on batch of {len(texts)}, splitting", flush=True)
        return encode_docs(m, texts[:h]) + encode_docs(m, texts[h:])


def main(name, out_root, limit):
    global TAG
    TAG = name
    from sentence_transformers import MultiVectorEncoder
    import sentence_transformers, transformers
    out = os.path.join(out_root, name)
    os.makedirs(os.path.join(out, "chunks"), exist_ok=True)
    docs, dids, queries, qids, qrels = load_corpus(name)
    m = MultiVectorEncoder(MODEL, device="cuda")
    tok = m.tokenizer
    lens = []
    for lo in range(0, len(docs), 2000):
        lens += [len(x) for x in tok(docs[lo:lo + 2000], add_special_tokens=True, truncation=False)["input_ids"]]
    order = sorted(range(len(docs)), key=lambda i: lens[i])
    if limit:
        order = order[:limit] + order[-limit:]
        qids, queries = qids[:32], queries[:32]
    keep = sorted(order)
    docs = [docs[i] for i in keep]; dids = [dids[i] for i in keep]; lens = [lens[i] for i in keep]
    qrels = {q: qrels[q] for q in qids}
    order = sorted(range(len(docs)), key=lambda i: -lens[i])   # longest first: OOM shows up at once
    print(f"[{name}] {len(docs)} docs, {sum(lens)} raw tokens (max {max(lens)}), {len(qids)} queries, "
          f"GPU {torch.cuda.get_device_name(0)}", flush=True)
    json.dump(dids, open(os.path.join(out, "doc_ids.json"), "w"))
    json.dump(qids, open(os.path.join(out, "query_ids.json"), "w"))
    json.dump(qrels, open(os.path.join(out, "qrels.json"), "w"))

    t0 = time.time()
    QT, qoff = flatten(encode_query(m, queries))
    print(f"[{name}] queries: {len(QT)} tokens, {time.time() - t0:.0f}s", flush=True)

    t0, done_tok = time.time(), 0
    n_chunks = (len(order) + CHUNK - 1) // CHUNK
    for c in range(n_chunks):
        idx = order[c * CHUNK:(c + 1) * CHUNK]
        embs, cur = [], []
        for i in idx + [None]:
            L = lens[cur[0]] if cur else 0
            if cur and (i is None or (len(cur) + 1) * L > TOKENS_PER_BATCH):
                embs += encode_docs(m, [docs[j] for j in cur])
                done_tok += sum(min(lens[j], 4096) for j in cur)
                cur = []
            if i is not None:
                cur.append(i)
        T, off = flatten(embs)
        np.savez(os.path.join(out, "chunks", f"{c:04d}.npz"), idx=np.array(idx), T=T, off=off)
        el = time.time() - t0
        print(f"[{name}] chunk {c + 1}/{n_chunks}  {done_tok / max(el, 1e-9):.0f} tok/s  {el / 60:.1f} min", flush=True)

    per_doc = [None] * len(docs)
    for c in range(n_chunks):
        with np.load(os.path.join(out, "chunks", f"{c:04d}.npz")) as z:   # read each member once (METHODS.md)
            idx, Tc, offc = z["idx"], z["T"], z["off"]
        for j, i in enumerate(idx):
            per_doc[i] = Tc[offc[j]:offc[j + 1]]
    T, off = flatten(per_doc)
    np.save(os.path.join(out, "tokens.npy"), T); np.save(os.path.join(out, "offsets.npy"), off)
    np.save(os.path.join(out, "q_tokens.npy"), QT); np.save(os.path.join(out, "q_offsets.npy"), qoff)
    meta = dict(model=MODEL, corpus=name, limit=limit, n_docs=len(docs), n_queries=len(qids),
                n_tokens=int(len(T)), tokens_per_doc=round(len(T) / len(docs), 2),
                q_tokens_per_query=round(len(QT) / len(qids), 2), dim=int(T.shape[1]),
                encode_doc_seconds=round(time.time() - t0, 1),
                max_abs_norm_dev=float(np.abs(np.linalg.norm(T, axis=1) - 1).max()),
                finite=bool(np.isfinite(T).all() and np.isfinite(QT).all()),
                gpu=torch.cuda.get_device_name(0), dtype=str(next(m.parameters()).dtype),
                sentence_transformers=sentence_transformers.__version__,
                transformers=transformers.__version__, torch=torch.__version__)
    json.dump(meta, open(os.path.join(out, "meta.json"), "w"), indent=1)
    shutil.rmtree(os.path.join(out, "chunks"))
    print(f"[{name}] {meta}", flush=True)
    print(f"[{name}] ENCODE DONE", flush=True)


def encode_query(m, queries):
    with torch.inference_mode():
        return to_np(m.encode_query(queries, batch_size=32, show_progress_bar=False))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]))
'''


def main():
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-U",
                    "sentence-transformers>=6.3", "transformers>=5.19", "datasets"], check=False)
    subprocess.run(["nvidia-smi", "-L"], check=False)
    os.makedirs(WORK, exist_ok=True)
    path = os.path.join(WORK, "worker.py")
    with open(path, "w") as f:
        f.write(WORKER)
    import torch
    ngpu = torch.cuda.device_count()
    print(f"{ngpu} GPUs, LIMIT={LIMIT}", flush=True)
    if ngpu == 0:
        sys.exit("no GPU: check the account's phone verification (docs/kaggle.md)")
    t0 = time.time()
    # one corpus per GPU; with a single GPU they run one after the other
    groups = [CORPORA] if ngpu == 1 else [[c] for c in CORPORA]
    procs = []
    for g, names in enumerate(groups):
        cmd = " && ".join(f"{sys.executable} {path} {n} {OUT} {LIMIT}" for n in names)
        procs.append((names, subprocess.Popen(["bash", "-c", cmd], env={**os.environ, "CUDA_VISIBLE_DEVICES": str(g)})))
    codes = []
    for names, p in procs:
        codes.append(p.wait())
        print(f"worker {names} exit code {codes[-1]} after {(time.time() - t0) / 60:.1f} min", flush=True)
    if any(codes):
        sys.exit(1)
    print("ALL DONE", flush=True)


if __name__ == "__main__":
    main()
