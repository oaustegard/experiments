"""Write headless-child tasks that ask a judge which output lines the agent needed.

    python3 run/judge_tasks.py IN.jsonl.gz OUT_tasks.jsonl --model haiku --n 8 [--seed 0] [--ids FILE]
    python3 run/judge_tasks.py collect WORKDIR IN.jsonl.gz OUT.jsonl     # results -> {id, needed:[0/1...]}

One binary verdict per line ("needed"), critique field before the verdict field,
per judge-eval-discipline. The judge sees the agent's intent, the numbered
output, and what the agent did next (hindsight); the student model later sees
only the intent and the output.
"""
import argparse, gzip, json, random, re, sys
from pathlib import Path

SYS = """You label tool output from a coding agent's session, to train a filter that hides unneeded lines from the agent.

You get: INTENT (what the agent wrote and the command it ran), OUTPUT (the tool's output with line numbers), and NEXT (what the agent did in its next turns, for hindsight).

Mark a line NEEDED if the agent needed the information on it to decide or carry out its next steps: removing that line would leave the agent missing something it used or should have used. Typical needed lines: the error and its location, the code lines the agent goes on to edit or reason about, a summary line with counts or the final status the agent acts on, a value the agent compares or quotes.

Mark a line NOT NEEDED if the agent would lose nothing without it: scaffold or boilerplate lines, routine progress lines, one of many repeated lines whose summary line is kept, code far from what the agent works on, blank lines.

Rules:
- Judge each line on its own. If several lines carry the same fact, mark the most informative one, plus any whose details are also used.
- Use NEXT to see what the agent relied on, but also mark lines the agent clearly needed even if it did not quote them, such as the context that makes a quoted line understandable.
- Do not mark a line only because it shares a word with the intent.

Return JSON: "critique" (two or three sentences on what the agent needed from this output), then "needed" (the list of needed line numbers, ascending; may be empty)."""

SCHEMA = {"type": "object", "properties": {"critique": {"type": "string"},
          "needed": {"type": "array", "items": {"type": "integer"}}},
          "required": ["critique", "needed"], "additionalProperties": False}


def prompt(s):
    # "thought:" fields read to Sonnet as a request for its own reasoning (pilot refusal); rename them
    q = re.sub(r"(?m)^thought:", "note:", s["query"]); fut = re.sub(r"(?m)^thought:", "note:", s["future"][:4000])
    out = "\n".join(f"{i+1:>4} | {l[:400]}" for i, l in enumerate(s["lines"]))
    return f"INTENT:\n{q}\n\nOUTPUT:\n{out}\n\nNEXT:\n{fut}\n"


def load(p):
    with gzip.open(p, "rt") as f:
        return [json.loads(l) for l in f]


def build(a):
    S = load(a.inp)
    if a.ids:
        order = Path(a.ids).read_text().split()          # keep the file's order: any prefix is a random sample
        byid = {s["id"]: s for s in S}
        pick = [byid[i] for i in order if i in byid]
    else:
        rng = random.Random(a.seed)
        pick = rng.sample(S, a.n)
    with open(a.out, "w") as f:
        for s in pick:
            f.write(json.dumps({"id": s["id"].replace(":", "_"), "prompt": prompt(s), "model": a.model,
                                "system_prompt": SYS, "json_schema": SCHEMA}) + "\n")
    print(f"{len(pick)} tasks -> {a.out}")


def collect(work, inp, out):
    S = {s["id"].replace(":", "_"): s for s in load(inp)}
    n = 0
    with open(out, "w") as f:
        for r in sorted(Path(work, "results").glob("*.json")):
            res = json.loads(r.read_text(), strict=False)
            so = res.get("structured_output")
            if not so:
                continue
            s = S[r.stem]
            lab = [0] * len(s["lines"])
            for k in so["needed"]:
                if 1 <= k <= len(lab):
                    lab[k - 1] = 1
            f.write(json.dumps({"id": s["id"], "needed": lab, "critique": so["critique"]}) + "\n"); n += 1
    print(f"{n} labelled -> {out}")


if __name__ == "__main__":
    if sys.argv[1] == "collect":
        collect(*sys.argv[2:5]); sys.exit()
    ap = argparse.ArgumentParser()
    ap.add_argument("inp"); ap.add_argument("out")
    ap.add_argument("--model", default="haiku"); ap.add_argument("--n", type=int, default=8)
    ap.add_argument("--seed", type=int, default=0); ap.add_argument("--ids")
    build(ap.parse_args())
