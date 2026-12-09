"""Kaggle job (T4 x2): encode every SPECTER-Bench text this experiment scores with SPECTER3-base.

Pushed by make_job.py, which prepends the sources of select_sets.py, sbdata.py and sets.yaml
as strings. The job downloads the selected release folders from the Hub, rebuilds the text
table with the same code the benchmark uses, and encodes it on both GPUs in fp16, length-sorted,
in batches capped at TOKENS_PER_BATCH padded tokens. Output: /kaggle/working/emb_<gpu>.npz with
sha1 keys and unit-norm float16 vectors (1,024-d, first dims = Matryoshka prefixes).

LIMIT > 0 encodes a random sample of that many texts (the pilot), plus FIDELITY texts saved in
float32 for comparison with a CPU fp32 encode.
"""
import os
import subprocess
import sys
import time

LIMIT = int(os.environ.get("LIMIT", "__LIMIT__"))
PART = "__PART__"  # "" = all texts; "1" = batches[1::2] of the two-GPU batching
OUT = "/kaggle/working"
WORK = "/kaggle/tmp" if os.path.isdir("/kaggle") else "/tmp/s3job"


def write_sources():
    os.makedirs(WORK, exist_ok=True)
    for name, src in SOURCES.items():  # noqa: F821  (prepended by make_job.py)
        with open(os.path.join(WORK, name), "w") as f:
            f.write(src)
    sys.path.insert(0, WORK)


def build_table():
    import json
    import random

    from huggingface_hub import hf_hub_download, snapshot_download

    import sbdata
    import select_sets
    man = hf_hub_download("allenai/specter-bench", "release_manifest.json", repo_type="dataset", local_dir=WORK)
    root = os.path.join(WORK, "sbdata")
    t0 = time.time()
    snapshot_download("allenai/specter-bench", repo_type="dataset", allow_patterns=select_sets.patterns(man),
                      local_dir=root, max_workers=16)
    print(f"downloaded in {time.time() - t0:.0f}s", flush=True)
    texts = sbdata.all_texts(root, select_sets.selected(man))
    keys = sorted(texts)
    print(f"{len(keys)} unique texts, {sum(len(t) for t in texts.values()) / 1e6:.0f}M chars", flush=True)
    fid = []
    if LIMIT:
        rng = random.Random(0)
        keys = rng.sample(keys, LIMIT)
        fid = keys[:FIDELITY]
    with open(os.path.join(WORK, "table.json"), "w") as f:
        json.dump({"keys": keys, "texts": [texts[k] for k in keys], "fidelity": fid}, f)


FIDELITY = 64


def main():
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-U", "sentence-transformers>=5.6", "transformers>=5.14"],
                   check=False)
    subprocess.run(["nvidia-smi", "-L"], check=False)
    write_sources()
    build_table()
    import torch
    ngpu = max(torch.cuda.device_count(), 1)
    print(f"{ngpu} GPUs", flush=True)
    procs = [subprocess.Popen([sys.executable, os.path.join(WORK, "encode_worker.py"), str(g), str(ngpu)] + ([PART] if PART else []),
                              env={**os.environ, "CUDA_VISIBLE_DEVICES": str(g)}) for g in range(ngpu)]
    codes = [p.wait() for p in procs]
    print("worker exit codes", codes, flush=True)
    if any(codes):
        sys.exit(1)


if __name__ == "__main__":
    main()
