"""Label the collected posts with Sky Labeler's five starting labels, Sonnet (claude -p) as the teacher.

    python3 -I run/label.py [--batch 25] [--workers 6]

The teacher reads each post as the extension's model will (the `state` text) and answers every label with
the extension's own wording (data/templates.json, copied from sky-labeler/core.js TEMPLATES): one option
for Sentiment, Sarcasm, Shitpost and Rage bait, and every topic that fits for Topic. Resumable: posts
already in data/labels.jsonl are skipped. Writes data/labels.jsonl: {id, labels: {label: option or [topics]}}.
"""
import argparse
import json
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"


def read_jsonl(path):
    return [json.loads(l) for l in open(path)] if Path(path).exists() else []


def claude(system, prompt, timeout=900):
    with tempfile.TemporaryDirectory() as tmp:
        cmd = ["claude", "-p", "--model", "sonnet", "--output-format", "json", "--setting-sources", "", "--strict-mcp-config",
               "--no-session-persistence", "--tools", "", "--system-prompt", system, prompt]
        r = subprocess.run(cmd, capture_output=True, text=True, cwd=tmp, timeout=timeout)
    env = json.loads(r.stdout)
    if env.get("is_error"):
        raise RuntimeError(env.get("result", "claude -p error")[:200])
    return env.get("result", ""), env.get("total_cost_usd") or 0.0


def opts(t):
    return t["criteria"] if t["type"] == "choice" else {"true": t["criteria"]["true"], "false": t["criteria"]["false"]}


def system_prompt(templates):
    spec = []
    for t in templates:
        how = "every option that fits, as a JSON list (\"other\" only when none of the others fits)" if t.get("multi") else "exactly one option key"
        spec.append(f"- {t['id']}: {t['instructions']} Answer with {how}. Options: " + "; ".join(f"{o} = {d}" for o, d in opts(t).items()))
    return ("You label Bluesky posts for small classifiers that a person trains in their browser. Each post is shown as the "
            "classifier reads it: the post's text, then any image or video alt text, link card and quoted post in brackets. "
            "Judge each post from that text alone, as a careful, fair-minded reader would. Reply with only a JSON object that "
            "maps each post id to an object of label -> answer, with option keys exactly as given (yes/no labels take "
            "\"true\" or \"false\").\n\nLabels:\n" + "\n".join(spec))


def check(t, x):
    """The answer as stored, or None when it is not a valid answer to label t."""
    if isinstance(x, bool):
        x = "true" if x else "false"   # Sonnet sometimes sends JSON booleans (experiments METHODS.md)
    o = opts(t)
    if t.get("multi"):
        xs = [x] if isinstance(x, str) else x
        if not isinstance(xs, list) or not xs or any(v not in o for v in xs):
            return None
        xs = [v for v in o if v in xs]   # option order
        if len(xs) > 1 and "other" in xs:
            xs.remove("other")
        return xs
    return x if isinstance(x, str) and x in o else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--batch", type=int, default=25)
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    templates = json.loads((DATA / "templates.json").read_text())
    posts = read_jsonl(DATA / "posts.jsonl")
    out_path = DATA / "labels.jsonl"
    done = {r["id"] for r in read_jsonl(out_path)}
    todo = [p for p in posts if p["id"] not in done]
    system = system_prompt(templates)
    batches = [todo[i: i + a.batch] for i in range(0, len(todo), a.batch)]

    def run(b):
        prompt = "\n\n".join(f"=== POST p{i} ===\n{p['state']}" for i, p in enumerate(b))
        err = None
        for _ in range(2):
            try:
                text, cost = claude(system, prompt)
                rep = json.loads(re.search(r"\{[\s\S]*\}", text).group(0))
                good = []
                for i, p in enumerate(b):
                    ans = rep.get(f"p{i}", {})
                    lab = {t["id"]: check(t, ans.get(t["id"])) for t in templates}
                    if all(v is not None for v in lab.values()):
                        good.append({"id": p["id"], "labels": lab})
                return good, cost
            except Exception as e:  # noqa: BLE001 - one retry, then the batch is left for a rerun
                err = e
        print("batch failed:", str(err)[:160], flush=True)
        return [], 0.0

    total, n = 0.0, 0
    with ThreadPoolExecutor(a.workers) as ex, open(out_path, "a") as f:
        for good, cost in ex.map(run, batches):
            total += cost
            n += len(good)
            for g in good:
                f.write(json.dumps(g) + "\n")
            f.flush()
            print(f"+{len(good)} labelled ({n} of {len(todo)}), ${total:.2f}", flush=True)
    print(f"{n} new labels, {len(todo) - n} unlabelled, ${total:.2f}")


if __name__ == "__main__":
    main()
