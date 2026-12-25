"""Matryoshka truncation on the same collections as SAQ: keep the first k numbers, rescale to unit length, as float32 or int8.

    python3 matryoshka.py        writes results/matryoshka.jsonl (int8 is one symmetric scale per axis, 99.9th percentile)
"""
import json

import numpy as np

from bench import HERE, Judge, load

DIMS = {768: (64, 128, 256, 512, 768), 1024: (64, 128, 256, 512, 1024)}


def main():
    with open(HERE / "results/matryoshka.jsonl", "w") as f:
        for name in ("quora-eg2", "bsky-eg2q", "fiqa-qwen"):   # the two models trained for truncation
            X, Q, rel = load(name)
            judge = Judge(X, Q, rel)
            for k in DIMS[X.shape[1]]:
                x, q = (a[:, :k] / np.linalg.norm(a[:, :k], axis=1, keepdims=True) for a in (X, Q))
                scale = np.quantile(np.abs(x), 0.999, axis=0) / 127
                for codec, by, v in (("float32", 4 * k, x), ("int8", k, np.clip(np.rint(x / scale), -127, 127).astype(np.float32) * scale)):
                    r = {"data": name, "d": X.shape[1], "dims": k, "codec": codec, "bytes": by, **judge(q @ v.T)}
                    print(json.dumps(r), flush=True)
                    f.write(json.dumps(r) + "\n")


if __name__ == "__main__":
    main()
