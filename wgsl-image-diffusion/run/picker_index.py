"""Pack the tag matrix into the static index the demo page's prompt picker loads.

    python3 -I run/picker_index.py

Reads results/tags/vocab.json and results/tags/afhq_tags.npz (multi-hot uint8 [photos, T]) and writes, to web/tags/:
  tags.bin    one bitset per tag over the photos: T rows of W = ceil(photos / 32) little-endian uint32 words, bit
              (i % 32) of word (i // 32) set when photo i has the tag. The count for a set of tags is the popcount
              of the AND of their rows. (78 tags x 494 words x 4 bytes = 154 KB.)
  vocab.json  the vocabulary (names, slots, counts, slot_order, photos) plus "words" (W).
"""
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "results" / "tags"
OUT = ROOT / "web" / "tags"


def pack(M):
    """uint8 [photos, T] -> uint32 [T, W] bitsets (little-endian bit order within each word)."""
    n, T = M.shape
    W = -(-n // 32)
    bits = np.zeros((T, W * 32), np.uint8)
    bits[:, :n] = M.T
    b8 = np.packbits(bits, axis=1, bitorder="little")        # [T, W * 4] bytes
    return np.ascontiguousarray(b8).view("<u4").reshape(T, W)


def main():
    vocab = json.loads((SRC / "vocab.json").read_text())
    M = np.load(SRC / "afhq_tags.npz")["tags"]
    assert M.shape == (vocab["photos"], len(vocab["names"])), (M.shape, vocab["photos"], len(vocab["names"]))
    assert (M.sum(0) == np.array(vocab["counts"])).all(), "vocab counts disagree with the matrix"
    P = pack(M)
    OUT.mkdir(parents=True, exist_ok=True)
    P.astype("<u4").tofile(OUT / "tags.bin")
    vocab["words"] = int(P.shape[1])
    (OUT / "vocab.json").write_text(json.dumps(vocab))
    print(f"{P.shape[0]} tags x {P.shape[1]} words -> {(OUT / 'tags.bin').stat().st_size} bytes; vocab.json written")


if __name__ == "__main__":
    main()
