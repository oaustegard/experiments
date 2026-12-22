#!/usr/bin/env python3
"""Inputs for the students that learn Jev's difficulty rating (student_job.js, student_fit.py).

    python3 student_data.py --out data/student        # Ettin token ids, option positions, Jev's probabilities, folds

Folds go by session. The held-out turns of round 4 (local_prompts.is_dev is false) are cut into three; a student that
scores one part trains on the other two and on the dev turns, so no turn is scored by a model that saw its session.
"""
import argparse, json, random
from pathlib import Path
import numpy as np
from local_prompts import H, R, is_dev

QUESTION = "choice: How hard is the work this message asks for, read with the previous reply for context?"
OPTIONS = [("trivial", "one step with nothing to work out"), ("routine", "the change or the steps are clear"),
           ("moderate", "the approach has to be worked out"), ("hard", "an unclear cause, a design tradeoff or a derivation")]
MAX_LEN, FOLDS = 768, 3


def fold(sid):
    """0..2 for a held-out session, -1 for a dev session (always in training)."""
    return -1 if is_dev(sid) else random.Random(f"fold-{sid}").randrange(FOLDS)


def is_val(sid):
    """An eighth of the sessions, used inside each training set to pick the epoch or the penalty."""
    return random.Random(f"val-{sid}").random() < 1 / 8


def ratings():
    return {r["id"]: [r["rating"][k] for k in R] for r in map(json.loads, open(H / "data/jev_esc.jsonl")) if "rating" in r}


def state(text):
    """The message first (its start and end), then the end of the previous reply, so a cut at MAX_LEN loses context, not the message."""
    prev, _, msg = text.rpartition("User message: ") if text.startswith("User message: ") else text.partition("\n\nUser message: ")
    prev = prev.removeprefix("Previous assistant reply (its end): ")
    if len(msg) > 2000:
        msg = msg[:1500] + " … " + msg[-500:]
    return f"Message: {msg}" + (f"\n\nPrevious reply (its end): {prev[-900:]}" if prev else "")


if __name__ == "__main__":
    from tokenizers import Tokenizer
    from huggingface_hub import hf_hub_download
    from local_prompts import items
    a = argparse.ArgumentParser(); a.add_argument("--out", type=Path, required=True); o = a.parse_args()
    o.out.mkdir(parents=True, exist_ok=True)
    tok = Tokenizer.from_file(hf_hub_download("jhu-clsp/ettin-encoder-17m", "tokenizer.json"))
    tok.no_truncation(); tok.no_padding()
    cls, sep, mask, pad = (tok.token_to_id(t) for t in ("[CLS]", "[SEP]", "[MASK]", "[PAD]"))
    enc = lambda s: tok.encode(s, add_special_tokens=False).ids
    head, pos = [cls, *enc(QUESTION), sep], []
    for n, d in OPTIONS:
        pos.append(len(head)); head += [mask, *enc(f" {n}: {d}")]
    head.append(sep)
    J, its = ratings(), sorted(items("all"))
    seqs = [head + enc(state(x))[: MAX_LEN - len(head) - 1] + [sep] for _, x in its]
    sid = [i.split("#")[0] for i, _ in its]
    g = np.array([J[i] for i, _ in its], np.float32)
    np.save(o.out / "ids.npy", np.array([t for s in seqs for t in s], np.uint32))
    np.save(o.out / "off.npy", np.cumsum([0] + [len(s) for s in seqs]).astype(np.uint32))
    np.save(o.out / "gold.npy", g / g.sum(1, keepdims=True))
    np.save(o.out / "fold.npy", np.array([fold(s) for s in sid], np.int32))
    np.save(o.out / "val.npy", np.array([is_val(s) for s in sid], np.int32))
    (o.out / "meta.json").write_text(json.dumps({"pos": pos, "pad": pad}))
    (o.out / "turns.json").write_text(json.dumps([i for i, _ in its]))
    L = [len(s) for s in seqs]
    print(len(its), "turns, tokens mean", round(np.mean(L)), "max", max(L), "prefix", len(head), "folds", np.unique([fold(s) for s in sid], return_counts=True))
