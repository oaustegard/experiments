"""Drive an ONNX step graph through the stepwise sampler on word problems.

    python3 validate.py --model /home/user/basil-artifacts/basil1b_step_int4.onnx --n 3

Prints, per question: the decoded answer, the number extracted, whether it
matches, passes run and seconds per pass.
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prompt import PromptBuilder  # noqa: E402
from stepwise import Stepper, generate_stepwise  # noqa: E402

QUESTIONS = [
    ("Sara has 4 bags with 6 marbles in each bag. She gives 5 marbles to her brother. How many marbles does Sara have left?", 19),
    ("A baker makes 48 muffins. He sells 3 boxes of 8 muffins each in the morning and 10 more muffins in the afternoon. How many muffins are left?", 14),
    ("Tom reads 12 pages every day for 5 days, then reads 15 more pages on the weekend. How many pages did Tom read in total?", 75),
    ("A ticket costs $7. A family buys 6 tickets and pays with a $50 bill. How much change do they get in dollars?", 8),
    ("There are 3 shelves with 14 books each. 9 books are borrowed and then 4 are returned. How many books are on the shelves now?", 37),
]


def last_number(text):
    text = text.replace(",", "")
    boxed = re.findall(r"\\boxed\{\s*\$?(-?\d+(?:\.\d+)?)", text)
    nums = boxed or re.findall(r"-?\d+(?:\.\d+)?", text)
    return None if not nums else float(nums[-1])  # None: no number found, not a wrong answer of 0


ap = argparse.ArgumentParser()
ap.add_argument("--model", required=True)
ap.add_argument("--ckpt", default="/home/user/basil-artifacts/hf")
ap.add_argument("--n", type=int, default=3)
ap.add_argument("--max-new-tokens", type=int, default=256)
ap.add_argument("--seed", type=int, default=0)
ap.add_argument("--threads", type=int, default=4)
ap.add_argument("--json", default=None, help="also write results here")
a = ap.parse_args()

pb = PromptBuilder(Path(a.ckpt) / "tokenizer" / "tokenizer.json")
t0 = time.time()
st = Stepper(a.model, a.threads)
print(f"model {a.model}\nsession load {time.time() - t0:.1f}s", flush=True)
results, n_ok = [], 0
for qi, (q, want) in enumerate(QUESTIONS[:a.n]):
    rng = np.random.default_rng(a.seed + qi)
    prompt = pb.build(q, think=False)
    st.pass_seconds = []
    t = time.time()
    out = generate_stepwise(st, prompt, a.max_new_tokens, pb.ids["im_end"], pb.ids["pad"], rng)
    dt = time.time() - t
    text = pb.decode(out)
    got = last_number(text)
    ok = got is not None and abs(got - want) < 1e-6
    n_ok += ok
    sp = float(np.mean(st.pass_seconds))
    print(f"\nQ{qi + 1}: {q}\n  prompt tokens {len(prompt)}, generated {len(out)} tokens, {len(st.pass_seconds)} passes, "
          f"{sp:.2f} s/pass, {dt:.0f}s total\n  answer text: {text!r}\n  extracted: {got}  expected: {want}  "
          f"{'CORRECT' if ok else 'WRONG'}", flush=True)
    results.append(dict(q=q, expected=want, text=text, extracted=got, correct=bool(ok), passes=len(st.pass_seconds),
                        sec_per_pass=sp, tokens=len(out)))
print(f"\n{n_ok}/{len(results)} correct; mean {np.mean([r['sec_per_pass'] for r in results]):.2f} s/pass "
      f"on {a.threads} threads")
if a.json:
    Path(a.json).write_text(json.dumps(results, indent=1))
