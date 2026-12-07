"""Dense feature groups beyond the prompt text: the incumbent's Jev outputs, the session so far, and the
turn's first k tool calls."""
import math
import numpy as np
from common import TIERS
from nonneural import dense

HIST = ["prev_offer", "prev_tools_log", "prev_out_log", "prev_errors", "prev_files", "prev_agents", "prev_escalated",
        "go_after_offer", "go_after_heavy", "short_after_heavy", "first", "idx_log"]
TOOLS = ["Bash", "Read", "Edit", "Write", "Grep", "Glob", "Agent", "Skill", "ToolSearch", "WebFetch", "WebSearch"]


def jev_vec(t):
    j = t["jev"]
    p = [j["tier"][k] for k in TIERS]
    e = [j["effort"][k] for k in ("low", "high", "xhigh")]
    s = [j["scope"][k] for k in ("quick", "task", "project")]
    return p + [sum(i * v for i, v in enumerate(p))] + s + [j["judgeable"]] + e + [e[1] + 2 * e[2]]


def dense_vec(t, keys=None):
    if "_dense" not in t:
        t["_dense"] = dense(t)
    d = t["_dense"]
    return [d[k] for k in (keys or sorted(d))]


def traj_vec(t, k):
    """What is known after the turn's first k tool calls (k <= 40)."""
    ev = t["events"][:k]
    n = len(ev)
    v = [n, float(n >= k), sum(e["err"] for e in ev), float(any(e["err"] for e in ev[-2:])) if ev else 0.0,
         len({e["tool"] for e in ev}), math.log1p(ev[-1]["out"]) if ev else 0.0,
         math.log1p(ev[-1]["out"] / n) if ev else 0.0, math.log1p(ev[-1]["t"] or 0) if ev else 0.0,
         float(any((e.get("skill") or "").startswith("escalating") for e in ev)),
         sum(e["tool"].startswith("mcp__") or "__" in e["tool"] for e in ev)]
    v += [sum(e["tool"] == name for e in ev) for name in TOOLS]
    return v


def matrix(turns, groups, k=0):
    cols = []
    for t in turns:
        row = []
        if "J" in groups: row += jev_vec(t)
        if "D" in groups: row += dense_vec(t)
        if "H" in groups: row += dense_vec(t, HIST)
        if "K" in groups: row += traj_vec(t, k)
        cols.append(row)
    return np.array(cols, float)
