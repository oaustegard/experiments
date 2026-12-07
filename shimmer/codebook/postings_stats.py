"""Experiment 2 gate and postings accounting: largest posting list as a share of chunks, postings per chunk, for a few models.

    python3 postings_stats.py       (writes results/postings.json)
Index = encode, drop dims with query weight < 0.1 for hygiene models, u8-quantize, floor raised until <= 300 postings/chunk.
"""
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import eval_grid as eg  # noqa: E402
import muninn as MU  # noqa: E402
from muninn_corpus import page_dates, walk_corpus  # noqa: E402

CFG = {"stock": (15, 0.4, False), "stock+hygiene": (15, 0.4, True), "win n15 c0.2 hyg": (15, 0.2, True), "n15 c0.2 no-hyg": (15, 0.2, False),
       "n40 c0.2 hyg": (40, 0.2, True)}


def corpora():
    ch = list(walk_corpus())
    dates = page_dates()
    ch = [c for c in ch if MU.post(c.id) != MU.EXCLUDE_POST and (dates[MU.post(c.id)] is None or dates[MU.post(c.id)][:10] <= MU.CUT)]
    out = {"muninn": [c.text for c in ch]}
    if Path(eg.SITE_CORPUS).exists():
        out["site"] = eg.site_docs()[1]
    return out


if __name__ == "__main__":
    C = corpora()
    res = {}
    for n, (N, c, h) in CFG.items():
        class A: pass
        a = A(); a.model = None; a.neighbours, a.min_cos, a.hygiene, a.jargon = N, c, h, None
        enc = eg.Enc(*eg.load_model(a))
        for cn, texts in C.items():
            D = enc.docs(texts)
            V, info = eg.variants(D, enc.m.k1 + 1)
            r = {"postings_per_chunk_full": round(info["full"], 1), "postings_per_chunk_pruned": round(info["pruned"], 1), "floor": info["floor"]}
            for v in ("full", "pruned"):
                df = np.diff(V[v].tocsc().indptr)
                top = np.argsort(-df)[:5]
                r[f"largest_list_share_{v}"] = round(float(df[top[0]] / V[v].shape[0]), 3)
                r[f"top5_{v}"] = [(enc.m.tokens[t], round(float(df[t] / V[v].shape[0]), 2)) for t in top]
            res[f"{n} | {cn}"] = r
            print(n, cn, r, flush=True)
    json.dump(res, open(HERE / "results" / "postings.json", "w"), indent=1)
