"""Shared loading, the gold definition, the time split and the metrics."""
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).parent
DATA = HERE / "data"
TIERS = ["haiku", "sonnet", "opus", "fable"]
EFFORTS = ["low", "medium", "high", "xhigh"]
KINDS = ["chat", "mechanical", "build", "discover", "research"]
ORD = {"tier": TIERS, "effort": EFFORTS}
SPLIT_AT = "2026-11-20"   # turns from this UTC date on are the test set; fixed before any model was scored


def load():
    """Human turns in time order, each with .opus / .sonnet label dicts and .jev where present."""
    turns = [t for t in map(json.loads, open(DATA / "turns.jsonl")) if t["kind"] == "human"]
    for name in ("opus", "sonnet", "haiku"):
        p = DATA / f"labels_{name}.jsonl"
        lab = {r["id"]: r for r in map(json.loads, open(p))} if p.exists() else {}
        for t in turns:
            t[name] = lab.get(t["id"])
    p = DATA / "jev.jsonl"
    jev = {r["id"]: r for r in map(json.loads, open(p))} if p.exists() else {}
    for t in turns:
        t["jev"] = jev.get(t["id"])
    turns.sort(key=lambda t: (t["ts"] or "", t["sid"], t["idx"]))
    # what the session's earlier turns looked like: a hook can read this from the transcript
    prev = {}
    for t in turns:
        t["hist"] = prev.get(t["sid"])
        prev[t["sid"]] = {"n_tools": t["n_tools"], "out_tokens": t["out_tokens"], "tool_errors": t["tool_errors"],
                          "files": len(t["files"]), "agents": len(t["agents"]), "escalated": t["escalated"]}
    return turns


def gold(t, field):
    """The label both hindsight judges gave, or None."""
    a, b = t.get("opus"), t.get("sonnet")
    if not a or not b or a[field] != b[field]:
        return None
    return a[field]


def is_test(t):
    return (t["ts"] or "") >= SPLIT_AT


def ordinal_report(y, p, levels):
    """y, p: lists of level names. Exact, within-one, under-call and over-call rates, mean absolute error."""
    yi = np.array([levels.index(v) for v in y]); pi = np.array([levels.index(v) for v in p])
    d = pi - yi
    return {"n": len(y), "exact": float((d == 0).mean()), "within1": float((abs(d) <= 1).mean()),
            "under": float((d < 0).mean()), "over": float((d > 0).mean()), "mae": float(abs(d).mean())}


def auroc(y, s):
    """P(score of a positive > score of a negative); ties count half. None when one class is missing."""
    y = np.asarray(y, bool); s = np.asarray(s, float)
    if y.all() or not y.any():
        return None
    order = np.argsort(s, kind="mergesort")
    ranks = np.empty(len(s)); sv = s[order]
    i = 0
    while i < len(s):
        j = i
        while j + 1 < len(s) and sv[j + 1] == sv[i]:
            j += 1
        ranks[order[i:j + 1]] = (i + j) / 2 + 1
        i = j + 1
    n1 = y.sum(); n0 = len(y) - n1
    return float((ranks[y].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def boot_ci(fn, n, B=2000, seed=0):
    """95% bootstrap interval of fn(index array) over n items."""
    rng = np.random.default_rng(seed)
    vals = []
    for _ in range(B):
        v = fn(rng.integers(0, n, n))
        if v is not None:
            vals.append(v)
    return [float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))] if vals else None
