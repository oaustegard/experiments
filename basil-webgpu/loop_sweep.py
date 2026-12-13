"""GSM8K loop-count sweep for Basil-1B on our own PyTorch reference (basil_ref.py).

Torch port of stepwise.generate_stepwise: one token committed per denoise pass,
extend pass (sigma 0, zero latent) per finished block, fresh N(0,1) loop noise
every pass, latent carried between denoise passes of a block, KV on the device.
The core loop count is `n_loops` for both extend and denoise passes.

    python3 loop_sweep.py --ckpt /path/hf --loops 1,2,3,4,5,6,8 --n 200 --out results.jsonl

--gpus N: N worker processes, one per GPU (default: all visible); 0 = CPU, in-process.
--retrofit CKPT runs the model with a trained LoopRetrofit (loop_retrofit.py); rows carry --variant.
Rows are appended to --out as each item finishes; (loops, idx) already there are skipped.
Never imports the upstream Rhine-AI-Lab code.
"""
import argparse
import json
import math
import os
import re
import sys
import time
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from basil_ref import BasilRef, LoopRetrofit, top1_reduce  # noqa: E402
from prompt import PromptBuilder  # noqa: E402
from stepwise import alphas  # noqa: E402

BLOCK, DIM, VOCAB = 32, 2048, 65536


def last_number(text):
    # same rule as validate.py
    text = text.replace(",", "")
    boxed = re.findall(r"\\boxed\{\s*\$?(-?\d+(?:\.\d+)?)", text)
    nums = boxed or re.findall(r"-?\d+(?:\.\d+)?", text)
    return None if not nums else float(nums[-1])


def gold_of(answer):
    return float(answer.split("####")[-1].strip().replace(",", ""))


def load_gsm8k(n, split="test"):
    """First n items (all when n is None) of openai/gsm8k main/<split>, in order: [(question, gold)]."""
    rows = None
    try:
        from datasets import load_dataset
        ds = load_dataset("openai/gsm8k", "main", split=split)
        rows = [(r["question"], r["answer"]) for r in (ds if n is None else ds.select(range(n)))]
    except ImportError:
        pass
    if rows is None:
        try:
            import pandas as pd
            from huggingface_hub import hf_hub_download
            p = hf_hub_download("openai/gsm8k", f"main/{split}-00000-of-00001.parquet", repo_type="dataset")
            df = pd.read_parquet(p)
            df = df if n is None else df.head(n)
            rows = list(zip(df["question"], df["answer"]))
        except ImportError:
            pass
    if rows is None:  # no parquet reader: the Hub's datasets-server rows API (<=100 per call)
        import urllib.request
        rows = []
        while n is None or len(rows) < n:
            want = 100 if n is None else min(100, n - len(rows))
            u = ("https://datasets-server.huggingface.co/rows?dataset=openai/gsm8k&config=main"
                 f"&split={split}&offset={len(rows)}&length={want}")
            with urllib.request.urlopen(u, timeout=60) as r:
                got = json.load(r)["rows"]
            if not got:
                break
            rows += [(g["row"]["question"], g["row"]["answer"]) for g in got]
    assert n is None or len(rows) == n, f"got {len(rows)} GSM8K items, wanted {n}"
    return [(q, gold_of(a)) for q, a in rows]


@torch.no_grad()
def generate(bb, dev, dtype, prompt, max_new, stop_id, pad_id, seed, n_loops, parts=None):
    """Returns (generated ids, n_passes). Mirrors stepwise.generate_stepwise."""
    gen = torch.Generator(device=dev).manual_seed(seed)
    gauss = lambda: torch.randn((1, BLOCK, DIM), generator=gen, device=dev, dtype=dtype)  # noqa: E731
    p_len = len(prompt)
    assert p_len % BLOCK == 0
    end_pos = p_len + max_new
    x0 = torch.full((end_pos + BLOCK,), pad_id, dtype=torch.long, device=dev)
    x0[:p_len] = torch.tensor(prompt, device=dev)
    al = alphas()
    past, cache_len, n_passes, generated = None, 0, 0, []

    def extend(ids):
        nonlocal past, cache_len, n_passes
        pos = torch.arange(cache_len, cache_len + BLOCK, device=dev)[None]
        z = torch.zeros((1, BLOCK, DIM), device=dev, dtype=dtype)
        sig = torch.zeros(1, device=dev, dtype=dtype)
        _, _, kvs = bb.hidden(ids[None], pos, sig, z, gauss(), past, n_loops, parts)
        past, cache_len = kvs, cache_len + BLOCK
        n_passes += 1

    for b in range(p_len // BLOCK, (end_pos - 1) // BLOCK + 1):
        lo, hi = b * BLOCK, (b + 1) * BLOCK
        while cache_len < lo:
            extend(x0[cache_len:cache_len + BLOCK])
        cols = torch.arange(lo, hi, device=dev)
        valid = (cols >= p_len) & (cols < end_pos)
        n_valid = int(valid.sum())
        rnd = torch.randint(0, VOCAB, (BLOCK,), generator=gen, device=dev)
        xt = torch.where(valid, rnd, x0[lo:hi])
        frozen = torch.zeros(BLOCK, dtype=torch.bool, device=dev)
        latent = torch.zeros((1, BLOCK, DIM), device=dev, dtype=dtype)
        pos = torch.arange(cache_len, cache_len + BLOCK, device=dev)[None]
        for step in range(n_valid):
            sig = torch.tensor([-math.log(max(float(al[step]), 1e-12))], device=dev, dtype=dtype)
            logits, latent, _ = bb.logits(xt[None], pos, sig, latent, gauss(), past, n_loops, parts)
            token, prob, _ = top1_reduce(logits.float())
            score = torch.where(valid & ~frozen, prob[0], torch.full_like(prob[0], -math.inf))
            pick = int(score.argmax())
            xt[pick] = token[0, pick]
            frozen[pick] = True
            n_passes += 1
        x0[lo:hi] = torch.where(valid, xt, x0[lo:hi])
        toks = x0[max(p_len, lo):min(end_pos, hi)].tolist()
        if stop_id in toks:
            generated.extend(toks[:toks.index(stop_id)])
            break
        generated.extend(toks)
    return generated, n_passes


def append_row(path, row):
    line = (json.dumps(row) + "\n").encode()
    fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)
    try:
        os.write(fd, line)  # one write on an O_APPEND fd: rows from workers don't interleave
    finally:
        os.close(fd)


def worker(name, dev, work, a, items):
    """work: [(loops, idx)]; items: [(question, gold)] indexed by idx."""
    def log(*m):
        print(f"[{name}]", *m, flush=True)
    dtype = {"fp32": torch.float32, "bf16": torch.bfloat16, "fp16": torch.float16}[a.dtype]
    model = BasilRef.load(a.ckpt).to(device=dev, dtype=dtype)
    bb = model.backbone
    parts = None
    if a.retrofit:
        parts = LoopRetrofit(bb)
        parts.load_state_dict(torch.load(a.retrofit, map_location="cpu")["state_dict"])
        parts = parts.to(device=dev, dtype=dtype).eval()
    pb = PromptBuilder(Path(a.ckpt) / "tokenizer" / "tokenizer.json")
    log(f"model on {dev} {a.dtype}; {len(work)} items")
    for k, (loops, idx) in enumerate(work):
        q, gold = items[idx]
        prompt = pb.build(q, think=False)
        if dev.startswith("cuda"):
            torch.cuda.synchronize(dev)
        t = time.time()
        ids, n_passes = generate(bb, dev, dtype, prompt, a.max_new, pb.ids["im_end"], pb.ids["pad"],
                                 a.seed * 1_000_003 + idx * 101 + loops, loops, parts)
        if dev.startswith("cuda"):
            torch.cuda.synchronize(dev)
        dt = time.time() - t
        text = pb.decode(ids)
        pred = last_number(text)
        ok = pred is not None and abs(pred - gold) < 1e-6
        append_row(a.out, dict(hf_repo=a.hf_repo, variant=a.variant, loops=loops, idx=idx, gold=gold, pred=pred, correct=bool(ok),
                               n_passes=n_passes, seconds=dt, ms_per_pass=1000 * dt / max(n_passes, 1),
                               text=text))
        log(f"{k + 1}/{len(work)} loops={loops} idx={idx} gold={gold} pred={pred} "
            f"{'OK' if ok else 'WRONG'} passes={n_passes} {dt:.1f}s")


def _proc(name, dev, work, a, items):
    worker(name, dev, work, a, items)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", required=True, help="HF snapshot dir (config.json, model.safetensors, tokenizer/)")
    ap.add_argument("--hf-repo", default="Rhine-AI/basil-1b", help="downloaded into --ckpt if absent")
    ap.add_argument("--loops", default="1,2,3,4,5,6,8")
    ap.add_argument("--n", type=int, default=200)
    ap.add_argument("--start", type=int, default=0, help="first item index; items start..n-1 run, so two machines can split one sweep")
    ap.add_argument("--descending", action="store_true", help="run items from n-1 down to start, to meet an ascending run on another machine")
    ap.add_argument("--max-new", type=int, default=256)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--out", default="results.jsonl")
    ap.add_argument("--gpus", type=int, default=None, help="worker count, one per GPU; 0 = CPU; default all visible")
    ap.add_argument("--dtype", default="fp32", choices=["fp32", "bf16", "fp16"])
    ap.add_argument("--retrofit", default=None, help="LoopRetrofit checkpoint from loop_retrofit.py (best.pt / last.pt)")
    ap.add_argument("--variant", default=None, help="label stored in each row; default: the retrofit file's stem, else none")
    a = ap.parse_args()
    if a.variant is None and a.retrofit:
        a.variant = Path(a.retrofit).stem

    ck = Path(a.ckpt)
    if not (ck / "config.json").exists() or not (ck / "model.safetensors").exists():
        from huggingface_hub import snapshot_download
        print(f"downloading {a.hf_repo} -> {ck}", flush=True)
        snapshot_download(a.hf_repo, local_dir=str(ck))
    loops = [int(x) for x in a.loops.split(",")]
    n_gpus = torch.cuda.device_count() if a.gpus is None else a.gpus
    assert n_gpus <= torch.cuda.device_count(), f"--gpus {n_gpus} but {torch.cuda.device_count()} visible"
    done = set()
    if Path(a.out).exists():
        for line in Path(a.out).read_text().splitlines():
            if line.strip():
                r = json.loads(line)
                if r.get("hf_repo") == a.hf_repo and r.get("variant") == a.variant:
                    done.add((r["loops"], r["idx"]))
    items = load_gsm8k(a.n)
    order = range(a.n - 1, a.start - 1, -1) if a.descending else range(a.start, a.n)
    work = [(lp, i) for i in order for lp in loops if (lp, i) not in done]
    print(f"{len(work)} to run, {len(done)} already in {a.out}", flush=True)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    if not work:
        return
    if n_gpus == 0:
        worker("cpu", "cpu", work, a, items)
        return
    import multiprocessing as mp
    ctx = mp.get_context("spawn")
    procs = [(f"gpu{g}", ctx.Process(target=_proc, args=(f"gpu{g}", f"cuda:{g}", work[g::n_gpus], a, items)))
             for g in range(n_gpus)]
    for _, p in procs:
        p.start()
    for name, p in procs:
        p.join()
        print(f"[parent] {name} exit code {p.exitcode}", flush=True)
    if any(p.exitcode for _, p in procs):
        sys.exit(1)


if __name__ == "__main__":
    main()
