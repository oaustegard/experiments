"""Loops / quality quick check for the shipped SFT weights (the packed file's deq twin), CPU, 256 new tokens.
50 chat prompts (the 10 eval_log.json questions + 40 more), each under greedy and T 0.7 / top-k 40 with rep 1.0, 1.1, 1.2
(repetition penalty over the generated tokens, as web/app.js does). Loop = run/loops.py's loop_info rule: some 8-gram
occurs >= 3 times in the last 256 generated tokens. Stops on 100265 or 100257 (the page's rule).

  python3 olmicro-wgsl/run/sft_loops.py [deq.safetensors]        -> results/sft/loops.json (resumable per setting)
"""
import json
import os
import sys
import time
from pathlib import Path

import torch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
os.environ.setdefault("OLMICRO_DIR", "/home/user/olmicro-sft-out/final")
import loops  # noqa: E402
from chatml import prompt_ids, STOPS  # noqa: E402
from olmicro import load_weights  # noqa: E402
from tokenizers import Tokenizer  # noqa: E402

NEW = 256
SETTINGS = {"greedy": {"temp": 0.0}, "T0.7_rep1.0": {"temp": 0.7, "topk": 40, "rep": 1.0},
            "T0.7_rep1.1": {"temp": 0.7, "topk": 40, "rep": 1.1}, "T0.7_rep1.2": {"temp": 0.7, "topk": 40, "rep": 1.2}}

EXTRA = [
    "Who painted the Mona Lisa?", "What causes the seasons on Earth?", "How does a refrigerator work?",
    "Explain what a black hole is to a ten-year-old.", "What is the boiling point of water in Fahrenheit?",
    "Write a haiku about the ocean.", "Write a short story about a lost umbrella.", "Write a limerick about a cat.",
    "Write a two-line poem about winter.", "Describe a sunset in three sentences.",
    "Write a JavaScript function that reverses a string.", "How do I read a file line by line in Python?",
    "What does the SQL JOIN keyword do?", "Explain recursion with a simple example.",
    "What is the difference between HTTP and HTTPS?", "What is 15% of 240?", "If a train travels 60 miles in 1.5 hours, what is its average speed?",
    "Solve for x: 3x + 7 = 22.", "Is 91 a prime number?", "How many minutes are in a day?",
    "Give me a recipe for pancakes.", "How can I fall asleep faster?", "What are some tips for learning a new language?",
    "How do I stay motivated when working from home?", "Suggest three names for a pet goldfish.",
    "Summarize the causes of World War I in a short paragraph.", "What was the Renaissance?", "Who was Ada Lovelace?",
    "Explain photosynthesis in simple terms.", "What is the role of mitochondria in a cell?",
    "Translate 'Where is the library?' into French.", "Write a polite email asking my landlord to fix a leaking tap.",
    "Pretend you are a pirate and greet me.", "What are the pros and cons of electric cars?",
    "Explain the difference between weather and climate.", "List five healthy snacks.",
    "Tell me a fun fact about octopuses.", "Hi! How are you today?", "What is machine learning?",
    "Give me a one-sentence definition of democracy.",
]
PROMPTS = [r["question"] for r in json.load(open("/home/user/olmicro-sft-out/eval_log.json"))["after"]] + EXTRA
assert len(PROMPTS) == 50 and len(set(PROMPTS)) == 50


def gen(model, rows, cfg):
    B = len(rows)
    rngs = [torch.Generator().manual_seed(1000 + r["idx"]) for r in rows]
    lg, st = model.prefill_batch([r["ids"] for r in rows], max(len(r["ids"]) for r in rows) + NEW + 1)
    gens, done = [[] for _ in range(B)], [False] * B
    counts = torch.zeros(B, lg.shape[-1])
    reason = ["max tokens"] * B
    for step in range(NEW):
        nxt = loops.pick(lg, gens, counts, cfg, rngs)
        for b in range(B):
            if done[b]:
                continue
            t = int(nxt[b])
            if t in STOPS:
                done[b], reason[b] = True, "im_end" if t == STOPS[0] else "eos"
                continue
            gens[b].append(t)
            counts[b, t] += 1
        if all(done) or step == NEW - 1:
            break
        nxt = torch.where(torch.tensor(done), torch.zeros_like(nxt), nxt)
        lg = model.forward(nxt[:, None], st)
    return gens, reason


def main():
    torch.set_num_threads(4)
    deq = sys.argv[1] if len(sys.argv) > 1 else str(ROOT / "out" / "sft-olmicro-gq4-head_gq4-embed_int8-deq.safetensors")
    tok = Tokenizer.from_file(os.environ["OLMICRO_DIR"] + "/tokenizer.json")
    rows = [{"idx": i, "q": q, "ids": prompt_ids(tok, [{"role": "user", "content": q}])} for i, q in enumerate(PROMPTS)]
    out_p = ROOT / "results" / "sft" / "loops.json"
    out_p.parent.mkdir(parents=True, exist_ok=True)
    res = json.loads(out_p.read_text()) if out_p.exists() else {}
    model = loops.BModel(load_weights(deq))
    for name, cfg in SETTINGS.items():
        if name in res:
            continue
        t0 = time.time()
        gens, reason = [], []
        for i in range(0, len(rows), 25):
            g, r = gen(model, rows[i:i + 25], cfg)
            gens += g; reason += r
        recs = []
        for row, g, rs in zip(rows, gens, reason):
            info = loops.loop_info(g)
            recs.append({"q": row["q"], "answer": tok.decode(g), "n": len(g), "stop": rs, "loop": info["loop"], "onset": info["onset"]})
        n = len(recs)
        k = sum(r["loop"] for r in recs)
        res[name] = {"cfg": cfg, "loops": k, "n": n, "rate": k / n, "wilson": loops.wilson(k, n),
                     "stopped_early": sum(r["stop"] != "max tokens" for r in recs),
                     "mean_tokens": sum(r["n"] for r in recs) / n, "rows": recs}
        out_p.write_text(json.dumps(res, indent=1))
        print(name, f"loops {k}/{n}", f"{time.time() - t0:.0f} s", flush=True)


if __name__ == "__main__":
    main()
