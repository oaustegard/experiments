#!/usr/bin/env python3
"""Prompts for a local letter readout of the effort-escalator's question (the jev-mlx design: one forward pass over
Question / Choices / Text / "Answer: **", then the probabilities of the option letters; nothing is generated).

Both runtimes (local_job.js in a browser tab, local_mlx.py) take the token ids written here, so they read identical
input. Each variant is a fixed prefix, whose state is computed once and reused, and a tail for each turn.

    python3 local_prompts.py [--split dev|test|all] [--variants abcd,dcba,...] --out DIR
"""
import argparse, json, random, re
from pathlib import Path

H = Path(__file__).parent
R = ["trivial", "routine", "moderate", "hard"]
LETTERS = "ABCD"
# copied from escalator_replay.py (the deployed question); that module runs its replay on import
_src = (H / "escalator_replay.py").read_text()
CRITERIA = eval(re.search(r"^CRITERIA = (\{.*?^\})", _src, re.M | re.S)[1])  # noqa: S307  our own literal
QUESTION = ("How hard is the work this message asks for? Judge the work, read with the previous reply for context, not the "
            "length of the message.")
SETTING = ("A user message in a Claude Code session. The model works with tools (shell, files, web, GitHub) until the request "
           "is done. Reasoning effort is set per turn.")
# written for this test, not taken from the turns: (previous reply, message, rating)
SHOTS = [
    ("The build passes and the branch is pushed.", "what's the commit hash?", "trivial"),
    ("I'd rename the flag, update its two callers and the README. Shall I go ahead?", "yes, go ahead", "routine"),
    (None, "Search results sometimes come back empty after a deploy. Find out why and fix it.", "moderate"),
    ("I've changed the lock order, and the test passes locally.",
     "Still deadlocks about once a day in production, same as after your last two fixes.", "hard"),
    ("Here are the three options for the cache.", "I like the second one, what would it cost us?", "routine"),
    (None, "Compare our tokenizer with two alternatives on the eval set and write up which one we should use.", "moderate"),
    ("Done. The chart is in out/plot.png.", "thanks, looks good", "trivial"),
    (None, "Design how sessions should merge edits when two of them change the same file offline. No data may be lost.", "hard"),
]


def text_of(prev, prompt):
    return (f"Previous assistant reply (its end): {prev}\n\n" if prev else "") + f"User message: {prompt}"


def variant(name):
    """(user-message prefix, {rating: letter}). Names: abcd or dcba option order, '+shots' adds the examples."""
    order = R if name.startswith("abcd") else R[::-1]
    letter = {r: LETTERS[i] for i, r in enumerate(order)}
    p = f"{SETTING}\n\nQuestion: {QUESTION}\n\nChoices:\n" + "\n".join(f"{letter[r]}. {CRITERIA[r]}" for r in order) + "\n\n"
    if name.endswith("+shots"):
        p += "".join(f"Text:\n{text_of(a, b)}\n\nAnswer: **{letter[r]}**\n\n" for a, b, r in SHOTS)
    return p + "Text:\n", letter


def is_dev(sid):
    """A third of the sessions, fixed by session id, for choosing the prompt and fitting letter offsets."""
    return random.Random(f"local-{sid}").random() < 1 / 3


SECRET = re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[bp]-|"
                    r"hf_[A-Za-z0-9]{30,}|eyJ[\w-]{20,}\.[\w-]{20,}|-----BEGIN|"
                    r"(?i:password|secret|token|api[_-]?key)\s*[=:]\s*['\"]?[A-Za-z0-9_\-/+]{16,}")


def items(split):
    """(turn id, text). A turn that looks like it holds a credential is left out: these files are copied to another repo."""
    from digest import ADVISOR
    esc = {r["id"] for r in map(json.loads, open(H / "data/jev_esc.jsonl")) if "rating" in r}
    for t in map(json.loads, open(H / "data/turns.jsonl")):
        if t["id"] in esc and (split == "all" or is_dev(t["sid"]) == (split == "dev")):
            x = text_of(ADVISOR.sub("", t["prev_final"] or "").strip()[-1500:] or None, ADVISOR.sub("", t["prompt"])[:4000])
            if not SECRET.search(x):
                yield t["id"], x


if __name__ == "__main__":
    import numpy as np
    from tokenizers import Tokenizer
    from huggingface_hub import hf_hub_download
    a = argparse.ArgumentParser()
    a.add_argument("--split", default="dev"); a.add_argument("--limit", type=int); a.add_argument("--out", type=Path, required=True)
    a.add_argument("--variants", default="abcd,dcba,abcd+shots,dcba+shots")
    o = a.parse_args(); o.out.mkdir(parents=True, exist_ok=True)
    tok = Tokenizer.from_file(hf_hub_download("Qwen/Qwen3.5-0.8B", "tokenizer.json"))   # the same file in every size
    enc = lambda s: tok.encode(s, add_special_tokens=False).ids
    its = list(items(o.split))
    random.Random(1).shuffle(its); its = its[:o.limit]
    end = "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\nAnswer: **"   # Qwen bolds its letter; stopping before the ** left it 84% of the probability
    tails = [enc(x.replace("<|", "< |") + end) for _, x in its]    # a turn that quotes a special token must not become one
    V = {}
    for v in o.variants.split(","):
        p, letter = variant(v)
        lid = [enc(letter[r]) for r in R]
        assert all(len(x) == 1 for x in lid)
        V[v] = {"prefix": enc("<|im_start|>user\n" + p), "letters": [x[0] for x in lid]}   # letters in R order
    np.save(o.out / "ids.npy", np.array([i for t in tails for i in t], np.uint32))
    np.save(o.out / "off.npy", np.cumsum([0] + [len(t) for t in tails]).astype(np.uint32))
    (o.out / "meta.json").write_text(json.dumps({"variants": V}))
    (o.out / "turns.json").write_text(json.dumps([i for i, _ in its]))
    print(len(its), "turns, tail tokens mean", sum(map(len, tails)) / len(tails), "max", max(map(len, tails)), {k: len(x["prefix"]) for k, x in V.items()})
