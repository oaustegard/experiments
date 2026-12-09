"""Worker half of encode_job.py: one process per GPU (CUDA_VISIBLE_DEVICES set by the parent)."""
import json
import os
import sys
import time

MODEL = "allenai/specter3-base"
MAX_LEN = 4096
TOKENS_PER_BATCH = 24576
OUT = "/kaggle/working"
WORK = os.path.dirname(os.path.abspath(__file__))


def worker(gpu: int, ngpu: int):
    import numpy as np
    import torch
    from sentence_transformers import SentenceTransformer

    tab = json.load(open(os.path.join(WORK, "table.json")))
    keys, texts = tab["keys"], tab["texts"]
    model = SentenceTransformer(MODEL, device="cuda", model_kwargs={"torch_dtype": torch.float16})
    model.max_seq_length = MAX_LEN
    tok = model.tokenizer
    lens = [min(len(x), MAX_LEN) for x in tok(texts, add_special_tokens=True, truncation=False)["input_ids"]]
    order = sorted(range(len(texts)), key=lambda i: -lens[i])
    batches, cur = [], []
    for i in order:
        if cur and (len(cur) + 1) * lens[cur[0]] > TOKENS_PER_BATCH:
            batches.append(cur)
            cur = []
        cur.append(i)
    if cur:
        batches.append(cur)
    mine = batches[gpu::ngpu]
    total_tok = sum(lens[i] for b in mine for i in b)
    print(f"[gpu{gpu}] {sum(map(len, mine))} texts in {len(mine)} batches, {total_tok / 1e6:.1f}M tokens", flush=True)
    idx, vecs = [], []
    t0, done_tok = time.time(), 0
    for n, b in enumerate(mine):
        with torch.inference_mode():
            e = model.encode([texts[i] for i in b], batch_size=len(b), convert_to_numpy=True,
                             normalize_embeddings=True, show_progress_bar=False)
        if not np.isfinite(e).all():
            print(f"[gpu{gpu}] NON-FINITE in batch {n} (len {lens[b[0]]})", flush=True)
        idx += b
        vecs.append(e.astype(np.float32))
        done_tok += sum(lens[i] for i in b)
        if n % 50 == 0 or n == len(mine) - 1:
            el = time.time() - t0
            print(f"[gpu{gpu}] batch {n + 1}/{len(mine)} {done_tok / 1e6:.1f}/{total_tok / 1e6:.1f}M tok "
                  f"{done_tok / max(el, 1e-9):.0f} tok/s, {el / 60:.1f} min", flush=True)
    V = np.concatenate(vecs)
    np.savez(os.path.join(OUT, f"emb_{gpu}.npz"), keys=np.array([keys[i] for i in idx]), emb=V.astype(np.float16))
    fid = set(tab["fidelity"])
    if fid:
        sel = [j for j, i in enumerate(idx) if keys[i] in fid]
        np.savez(os.path.join(OUT, f"fid_{gpu}.npz"), keys=np.array([keys[idx[j]] for j in sel]), emb=V[sel])
    print(f"[gpu{gpu}] done {time.time() - t0:.0f}s", flush=True)



if __name__ == "__main__":
    worker(int(sys.argv[1]), int(sys.argv[2]))
