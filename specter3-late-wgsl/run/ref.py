"""Check run/late.py against the checkpoint loaded by sentence-transformers (MultiVectorEncoder, fp32), and write the
fixture the WGSL engine is checked against.

For each fixture query: token vectors from late.py and from the reference (encode_query, one query per call, so no
padding), compared per token (cosine, max |diff|). Run with --causal to score late.py with causal attention, the
check that tells which mask the checkpoint uses. Writes test/fixture.json (texts, ids, kept positions, shapes) and
test/vectors.f32 (late.py's token vectors, all queries back to back) unless --no-write.
"""
from __future__ import annotations

import argparse, json, sys, time
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import late  # noqa: E402

INSTR = "Instruct: Given a biomedical question, find relevant scientific papers using their title and abstract.\nQuery: "
QUERIES = [INSTR + "interleukin 6 receptor signaling in rheumatoid arthritis",
           INSTR + "tyrosine kinase targeted by crizotinib in non-small-cell lung cancer patients carrying a gene rearrangement",
           INSTR + "TNFRSF1A",
           "matrix metalloproteinase 9 as a biomarker of plaque instability",
           INSTR + "Which cytokine, made by Th17 cells, recruits neutrophils in psoriasis? (IL-17A; CTACK/CCL27)"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--causal", action="store_true")
    ap.add_argument("--no-write", action="store_true")
    a = ap.parse_args()
    torch.set_num_threads(4)
    sys.path.insert(0, str(late.MDIR))
    from sentence_transformers import MultiVectorEncoder
    ref = MultiVectorEncoder(str(late.MDIR), device="cpu", trust_remote_code=True, model_kwargs={"dtype": torch.float32})
    W = late.load_weights()
    m = late.Late(W, causal_attention=a.causal)
    tok = late.tokenizer()
    fixture, vecs, worst = [], [], 0.0
    for text in QUERIES:
        ids = late.query_ids(tok, text)
        t0 = time.time(); mine = m.encode_ids(ids); dt = time.time() - t0
        theirs = ref.encode_query([text])[0]
        theirs = theirs[theirs.abs().sum(1) > 0].float()
        assert theirs.shape == mine.shape, (theirs.shape, mine.shape)
        cos = (mine * theirs).sum(1) / (mine.norm(dim=1) * theirs.norm(dim=1))
        diff = (mine - theirs).abs().max().item()
        worst = max(worst, 1 - cos.min().item())
        print(f"{len(ids):3d} ids -> {mine.shape[0]:3d} vectors  min cos {cos.min().item():.8f}  max|diff| {diff:.2e}  "
              f"({dt:.2f} s)  {text[len(INSTR):][:50] if text.startswith(INSTR) else text[:50]!r}")
        span = late.instruction_span(ids)
        fixture.append({"text": text, "ids": ids, "span": span, "n": int(mine.shape[0])})
        vecs.append(mine.numpy().astype(np.float32))
    print(f"worst 1-cos {worst:.2e}")
    if not a.no_write and not a.causal:
        out = HERE.parent / "test"; out.mkdir(exist_ok=True)
        json.dump({"queries": fixture}, open(out / "fixture.json", "w"), indent=1)
        np.concatenate(vecs).tofile(out / "vectors.f32")


if __name__ == "__main__":
    main()
