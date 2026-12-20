"""Turn results/tags/afhq_tags.jsonl into the tag model's vocabulary and per-photo tag sets.

    python3 -I run/build_tags.py [--min-breed 40]

Writes results/tags/vocab.json (tag names in row order, slot of each tag, photo count per tag) and
results/tags/afhq_tags.npz (multi-hot uint8 [15803, T], row i = photo i of afhq64.npz / afhq256.npz). Breeds are
lower-cased and kept only with at least --min-breed photos; the rest count as no breed.
"""
import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1] / "results" / "tags"
SLOTS = ["species", "breed", "colors", "pattern", "eyes", "mouth", "age", "bg"]
ALIAS = {"sheltie": "shetland sheepdog", "husky": "siberian husky", "pitbull": "pit bull",
         "american pit bull terrier": "pit bull", "corgi": "pembroke welsh corgi", "yorkie": "yorkshire terrier"}
SKIP = {("breed", "none"), ("eyes", "not visible"), ("species", "other")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-breed", type=int, default=40)
    a = ap.parse_args()
    R = sorted((json.loads(x) for x in (HERE / "afhq_tags.jsonl").read_text().splitlines()), key=lambda r: r["i"])
    assert [r["i"] for r in R] == list(range(len(R)))
    for r in R:
        b = r["breed"].strip().lower()
        r["breed"] = ALIAS.get(b, b)
    nb = Counter(r["breed"] for r in R)
    def vals(r, s):
        v = r[s] if s == "colors" else [r[s]]
        if s == "breed" and nb[r["breed"]] < a.min_breed:
            v = ["none"]
        return [x for x in v if (s, x) not in SKIP]
    cnt = Counter((s, x) for r in R for s in SLOTS for x in set(vals(r, s)))
    tags = sorted(cnt, key=lambda k: (SLOTS.index(k[0]), -cnt[k]))
    label = lambda k: k[1] + " eyes" if k[0] == "eyes" else k[1]  # noqa: E731  ('brown' is also a fur colour)
    idx = {k: j for j, k in enumerate(tags)}
    M = np.zeros((len(R), len(tags)), np.uint8)
    for i, r in enumerate(R):
        for s in SLOTS:
            for x in vals(r, s):
                M[i, idx[(s, x)]] = 1
    np.savez_compressed(HERE / "afhq_tags.npz", tags=M)
    vocab = {"names": [label(k) for k in tags], "slots": [s for s, _ in tags], "counts": [cnt[k] for k in tags],
             "slot_order": SLOTS, "photos": len(R)}
    (HERE / "vocab.json").write_text(json.dumps(vocab, indent=1))
    print(len(tags), "tags;", {s: sum(1 for t in tags if t[0] == s) for s in SLOTS}, "tags per photo",
          round(float(M.sum(1).mean()), 2))


if __name__ == "__main__":
    main()
