"""Python reference trace for the web page's seeded run: the contract's stepwise loop on the ONNX graph
with the same mulberry32 + Box-Muller noise as web/prng.js, so per-pass top-1 tokens are comparable.

    python3 trace.py --model /home/user/basil-artifacts/basil1b_step_int4.onnx --seed 1 --out trace.json
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from prompt import PromptBuilder  # noqa: E402
from stepwise import BLOCK, DIM, VOCAB, Stepper, generate_stepwise  # noqa: E402

MARBLES = "Sara has 4 bags with 6 marbles in each bag. She gives 5 marbles to her brother. How many marbles does Sara have left?"


class Stream:
    """web/prng.js, vectorised. Output k of the mulberry32 stream is a function of (seed, k) alone."""

    def __init__(self, seed):
        self.seed, self.k = np.uint32(seed), 0

    def uniform(self, n):
        k = np.arange(self.k + 1, self.k + 1 + n, dtype=np.uint64)
        self.k += n
        a = ((np.uint64(self.seed) + k * np.uint64(0x6D2B79F5)) & np.uint64(0xFFFFFFFF)).astype(np.uint32)
        t = a
        t = (t ^ (t >> np.uint32(15))) * (t | np.uint32(1))
        t = t ^ (t + (t ^ (t >> np.uint32(7))) * (t | np.uint32(61)))
        t = t ^ (t >> np.uint32(14))
        return t.astype(np.float64) / 4294967296.0

    # duck-typed for stepwise.generate_stepwise
    def standard_normal(self, shape, dtype=np.float32):
        n = int(np.prod(shape))
        u = self.uniform(n).reshape(-1, 2)
        r = np.sqrt(-2.0 * np.log(1.0 - u[:, 0]))
        th = 2.0 * np.pi * u[:, 1]
        z = np.stack([r * np.cos(th), r * np.sin(th)], 1).reshape(shape)
        return z.astype(dtype)

    def integers(self, lo, hi, size):
        return np.floor(self.uniform(size) * (hi - lo)).astype(np.int64) + lo


class Recording(Stepper):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.tokens = []

    def denoise(self, xt, sigma, latent, noise):
        out = super().denoise(xt, sigma, latent, noise)
        self.tokens.append(out[0][0].tolist())
        return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", "--onnx", dest="model", default="/home/user/basil-artifacts/basil1b_step_int4.onnx",
                    help="graph to trace; a loop count S is read from its KV inputs, or pass --loops to pick basil1b_step_int4_L{S}.onnx")
    ap.add_argument("--loops", type=int, default=None, help="use basil1b_step_int4_L{S}.onnx next to --model (S=4: the canonical graph)")
    ap.add_argument("--ckpt", default="/home/user/basil-artifacts/hf")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--question", default=MARBLES)
    ap.add_argument("--max-new-tokens", type=int, default=256)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    if a.loops is not None and a.loops != 4:
        a.model = str(Path(a.model).with_name(f"basil1b_step_int4_L{a.loops}.onnx"))
    pb = PromptBuilder(Path(a.ckpt) / "tokenizer" / "tokenizer.json")
    prompt = pb.build(a.question, think=False)
    st = Recording(a.model, 4)
    out = generate_stepwise(st, prompt, a.max_new_tokens, pb.ids["im_end"], pb.ids["pad"], Stream(a.seed))
    text = pb.decode(out)
    Path(a.out).write_text(json.dumps({"seed": a.seed, "question": a.question, "prompt_ids": prompt, "passes": st.tokens, "model": Path(a.model).name, "loops": (len(st.kv_in) // 2 - 9) // 5,
                                       "tokens": out, "text": text}))
    print(f"{len(st.tokens)} denoise passes, {len(out)} tokens\n{text!r}")
