"""Worker half of encode_job.py: one process per GPU (CUDA_VISIBLE_DEVICES set by the parent)."""
import json
import os
import sys
import time

MODEL = "allenai/specter3-base"
MAX_LEN = 4096
TOKENS_PER_BATCH = 24576
ATTN_BUDGET = 2 * 4096 * 4096  # batch * len^2: attention scores dominate memory at long lengths
OUT = "/kaggle/working"
WORK = os.path.dirname(os.path.abspath(__file__))


def encode_safe(model, batch):
    """Encode one batch; on CUDA OOM, split it in half and retry (a single text that still fails is fatal)."""
    import torch
    try:
        with torch.inference_mode():
            return model.encode(batch, batch_size=len(batch), convert_to_numpy=True,
                                normalize_embeddings=True, show_progress_bar=False)
    except torch.OutOfMemoryError:
        torch.cuda.empty_cache()
        if len(batch) == 1:
            raise
        import numpy as np
        h = len(batch) // 2
        print(f"OOM on batch of {len(batch)}, splitting", flush=True)
        return np.concatenate([encode_safe(model, batch[:h]), encode_safe(model, batch[h:])])


def worker(gpu: int, ngpu: int, part: int = -1, nparts: int = 2):
    import numpy as np
    import torch
    from sentence_transformers import SentenceTransformer

    tab = json.load(open(os.path.join(WORK, "table.json")))
    keys, texts = tab["keys"], tab["texts"]
    model = SentenceTransformer(MODEL, device="cuda", model_kwargs={"torch_dtype": torch.float16})
    model.max_seq_length = MAX_LEN
    tok = model.tokenizer
    lens = []  # chunked: holding every text's token ids at once costs several GB of host RAM per worker
    for lo in range(0, len(texts), 10000):
        lens += [min(len(x), MAX_LEN) for x in tok(texts[lo:lo + 10000], add_special_tokens=True, truncation=False)["input_ids"]]
    order = sorted(range(len(texts)), key=lambda i: -lens[i])
    batches, cur = [], []
    for i in order:
        L = lens[cur[0]] if cur else 0
        if cur and ((len(cur) + 1) * L > TOKENS_PER_BATCH or (len(cur) + 1) * L * L > ATTN_BUDGET):
            batches.append(cur)
            cur = []
        cur.append(i)
    if cur:
        batches.append(cur)
    if part >= 0:  # rerun one half of an earlier two-GPU run: its batches[part::nparts], spread over this run's GPUs
        batches = batches[part::nparts]
    mine = batches[gpu::ngpu]
    total_tok = sum(lens[i] for b in mine for i in b)
    print(f"[gpu{gpu}] {sum(map(len, mine))} texts in {len(mine)} batches, {total_tok / 1e6:.1f}M tokens", flush=True)
    idx, vecs = [], []
    t0, done_tok = time.time(), 0
    for n, b in enumerate(mine):
        e = encode_safe(model, [texts[i] for i in b])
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
    np.savez(os.path.join(OUT, f"emb_{gpu}.npz" if part < 0 else f"emb_p{part}_{gpu}.npz"), keys=np.array([keys[i] for i in idx]), emb=V.astype(np.float16))
    fid = set(tab["fidelity"])
    if fid:
        sel = [j for j, i in enumerate(idx) if keys[i] in fid]
        np.savez(os.path.join(OUT, f"fid_{gpu}.npz"), keys=np.array([keys[idx[j]] for j in sel]), emb=V[sel])
    print(f"[gpu{gpu}] done {time.time() - t0:.0f}s", flush=True)



if __name__ == "__main__":
    worker(int(sys.argv[1]), int(sys.argv[2]), *map(int, sys.argv[3:]))
