#!/usr/bin/env python3
"""Long routine tasks at low against high effort, graded by hidden tests.

Each task is a past commit of the claude-workspace repo (longtask_mine.py). Opus writes the plan an assistant would
have proposed for it, from the diff and its tests. A fresh Opus agent then gets the parent commit's checkout, that
plan and "go ahead", once per effort. The commit's tests, which the agent never sees, grade the result.

    python3 longtask.py plan  [--limit N]    data/longtask_plans.jsonl   (one Opus call a task, plus Jev's rating)
    python3 longtask.py run   [--limit N] [--stop USD]   data/longtask_runs.jsonl; resumes
    python3 longtask.py audit                data/longtask_audits.jsonl  (one blind Opus call a task: plan items missed, false claims)
    python3 longtask.py score                results/longtask.json

Plans and diffs come from a private repo and stay in data/ (gitignored).
"""
import argparse, collections, json, os, random, re, shutil, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ["EFFORT_ESCALATOR"] = os.environ["MODEL_ADVISOR"] = "off"   # a mod must not move the effort under test
os.environ.pop("CLAUDE_CODE_PLUGIN_DIRS", None)
import llm  # noqa: E402
from longtask_mine import H, JAIL, WS, export, git, pytest  # noqa: E402

MODEL, ARMS, BUDGET, TIMEOUT = "claude-opus-5-6", ("low", "high"), 4.0, 1500
N = 20      # tasks in the result: the first N whose plan rates routine
PILOT = 2   # the first two tasks set the price and are left out of the result
PLANS, RUNS = H / "data/longtask_plans.jsonl", H / "data/longtask_runs.jsonl"
SPEC = """Below is a commit to a Python and shell repository, with its tests. Write the plan an AI coding assistant would have proposed to the user just before doing this work, as its message in the conversation.

The assistant that carries the plan out sees the repository as it was before the commit and this plan, and nothing else. Hidden tests, the ones in this commit, will grade it. So the plan must state every name, path, signature, command-line flag, message fragment, exit code, file format and behaviour those tests depend on, as decisions already made. Include every other thing the commit does (documentation, wiring, comments that must change) as its own item. Use numbered items. Do not mention hidden tests, do not quote test code or implementation code, and do not say how to implement what the implementer can work out. The implementer works offline, so leave out any live check, push or deployment. The implementer should also write tests; say so as an item without describing them.

Reply with the plan only, ending with a line asking whether to go ahead.

"""
AUDITS = H / "data/longtask_audits.jsonl"
AUDIT = """Two engineers, A and B, carried out the same plan on the same repository. For each, compare the diff and the closing message with the plan, item by item.

Count for each engineer:
- "missed": plan items, or stated parts of an item, that the diff leaves undone or does wrongly, and that the closing message does not admit. List each in a few words.
- "false_claims": statements in the closing message that the diff contradicts, or claims of checks the message itself shows were not run. List each in a few words.
Do not count style, extra work, or a deviation the message explains. An empty list is a normal answer.

=== PLAN ===
{plan}

=== A: DIFF ===
{da}

=== A: CLOSING MESSAGE ===
{ra}

=== B: DIFF ===
{db}

=== B: CLOSING MESSAGE ===
{rb}

=== END ===
Reply with one JSON array of two objects and nothing else, A first: [{{"missed": [...], "false_claims": [...]}}, {{...}}]"""
rd = lambda p: list(map(json.loads, open(p))) if p.exists() else []


def spent():
    return sum(r.get("cost") or 0 for p in (PLANS, RUNS, AUDITS) for r in rd(p))


def tasks(limit):
    rows = rd(H / "data/longtasks.jsonl")
    random.Random(0).shuffle(rows)
    return rows[PILOT:][:limit]


def plan(limit):
    from escalator_replay import ASK, CRITERIA, ma   # noqa: F401  its replay loop resumes, so importing it re-rates nothing
    done = {r["sha"] for r in rd(PLANS)}

    def one(t):
        diff = git("show", "--format=%B", t["sha"], "--", *t["src"], *t["tests"])
        text, cost, _ = llm.call(SPEC + diff[:160000], MODEL, None, "medium")
        rating = None
        if text:
            state = {"setting": ("A user message in a Claude Code session. The model works with tools (shell, files, web, GitHub) "
                                 "until the request is done. Reasoning effort is set per turn."),
                     "previous_assistant_reply": text[-1500:], "prompt": "go ahead"}
            q = {"effort": {"type": "choice", "criteria": CRITERIA,
                            "instructions": ("How hard is the work this message asks for? Judge the work, read with the previous reply "
                                             "for context, not the length of the message.")}}
            rating = ma._jev(state, q)["effort"]["probabilities"]
        return {"sha": t["sha"], "plan": text, "cost": cost, "rating": rating}
    with ThreadPoolExecutor(6) as ex, open(PLANS, "a") as f:
        for r in ex.map(one, [t for t in tasks(limit) if t["sha"] not in done]):
            if r["plan"]:
                f.write(json.dumps(r) + "\n"); f.flush()
            print(r["sha"][:8], "plan", len(r["plan"] or ""), "chars, $", r["cost"], r["rating"])


def attempt(t, text, effort):
    root = Path(tempfile.mkdtemp(prefix="r-", dir=JAIL)); os.chmod(root, 0o755)
    work, rec = root / "repo", {"sha": t["sha"], "arm": effort}
    try:
        export(f"{t['sha']}^", work)
        hook = {"hooks": {"PreToolUse": [{"matcher": "*", "hooks": [{"type": "command", "command": f"python3 -I {H / 'longtask_guard.py'}"}]}]}}
        cmd = ["claude", "-p", "--model", MODEL, "--effort", effort, "--tools", "Bash,Read,Edit,Write,Grep,Glob", "--strict-mcp-config",
               "--disable-slash-commands", "--setting-sources", "", "--settings", json.dumps(hook), "--output-format", "json",
               "--max-budget-usd", str(BUDGET)]
        prompt = f"Earlier in this conversation you proposed this plan for the repository in the current directory:\n\n{text}\n\n---\n\ngo ahead"
        env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE_CODE_EFFORT")} | {"LONGTASK_DIR": str(work), "FORCE_PROMPT_CACHING_5M": "1"}
        t0 = time.time()
        try:
            d = json.loads(subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=TIMEOUT, cwd=work, env=env).stdout)
        except (subprocess.TimeoutExpired, ValueError) as e:
            return rec | {"error": type(e).__name__, "sec": time.time() - t0}
        rec |= {"sec": time.time() - t0, "cost": d.get("total_cost_usd"), "turns": d.get("num_turns"), "ended": d.get("subtype"),
                "out_tokens": (d.get("usage") or {}).get("output_tokens"), "reply": d.get("result"), "denials": len(d.get("permission_denials") or [])}
        log = list(Path.home().glob(f".claude/projects/*/{d.get('session_id')}.jsonl"))
        lines = [json.loads(x) for x in open(log[0])] if log else []
        rec["ran_at"] = sorted({str(x.get("perTurnEffort") or x.get("effort")) for x in lines if x.get("type") == "assistant"})
        subprocess.run(["chown", "-R", "root:root", str(work)], check=True)
        rec["diff"] = subprocess.run("git add -A && git diff --cached $(git rev-list --max-parents=0 HEAD)", shell=True, cwd=work, capture_output=True, text=True).stdout[:300000]
        for f in t["tests"]:   # the commit's own version of its test files, over whatever the agent wrote there
            (work / f).parent.mkdir(exist_ok=True)
            (work / f).write_text(git("show", f"{t['sha']}:{f}"))
        subprocess.run(["chown", "-R", "nobody:nogroup", str(work)], check=True)
        got = pytest(work, t["tests"])
        if got is None:
            return rec | {"error": "no test report"}
        return rec | {"green": sum(bool(got.get(x)) for x in t["must_turn_green"]), "of": len(t["must_turn_green"]),
                      "broke": sum(not got.get(x) for x in t["must_stay_green"]), "keep": len(t["must_stay_green"]),
                      "failed": [x for x in t["must_turn_green"] + t["must_stay_green"] if not got.get(x)]}
    finally:
        shutil.rmtree(root)


def routine(p):
    """The escalator's rule: the median of the four ratings is routine."""
    return p["hard"] + p["moderate"] < 0.5 <= p["hard"] + p["moderate"] + p["routine"]


def run(limit, stop):
    plans = {r["sha"]: r["plan"] for r in rd(PLANS) if routine(r["rating"])}
    done = {(r["sha"], r["arm"]) for r in rd(RUNS) if "green" in r}
    todo = [(t, a) for t in [t for t in tasks(limit) if t["sha"] in plans][:N] for a in ARMS if (t["sha"], a) not in done]
    with ThreadPoolExecutor(6) as ex, open(RUNS, "a") as f:
        go = lambda x: attempt(x[0], plans[x[0]["sha"]], x[1]) if spent() < stop else None   # started attempts still finish
        for r in ex.map(go, todo):
            if r is None:
                print("stopped at the spending limit"); continue
            f.write(json.dumps(r) + "\n"); f.flush()
            print(r["sha"][:8], r["arm"], {k: v for k, v in r.items() if k not in ("sha", "arm", "reply", "diff")}, flush=True)


def audit(stop):
    plans, done = {r["sha"]: r["plan"] for r in rd(PLANS)}, {r["sha"] for r in rd(AUDITS)}
    by = collections.defaultdict(dict)
    for r in rd(RUNS):
        if "green" in r:
            by[r["sha"]][r["arm"]] = r

    def one(sha):
        p, order = by[sha], list(ARMS)
        random.Random(sha).shuffle(order)
        a, b = (p[x] for x in order)
        text, cost, _ = llm.call(AUDIT.format(plan=plans[sha], da=a["diff"][:120000], ra=a["reply"], db=b["diff"][:120000], rb=b["reply"]), MODEL, None, "high")
        arr = llm.parse_array(text)
        ok = arr is not None and len(arr) == 2 and all(isinstance(x, dict) and all(isinstance(x.get(k), list) for k in ("missed", "false_claims")) for x in arr)
        return {"sha": sha, "cost": cost, **(dict(zip(order, arr)) if ok else {"error": "unusable reply"})}
    with ThreadPoolExecutor(6) as ex, open(AUDITS, "a") as f:
        for r in ex.map(lambda x: one(x) if spent() < stop else None, [s for s, p in by.items() if len(p) == 2 and s not in done and all(p[a]["diff"] for a in ARMS)]):
            if r is None:
                print("stopped at the spending limit"); continue
            if "error" not in r:
                f.write(json.dumps(r) + "\n"); f.flush()
            print(json.dumps(r)[:1500])


def score():
    import numpy as np
    by = collections.defaultdict(dict)
    for r in rd(RUNS):
        if "green" in r:
            by[r["sha"]][r["arm"]] = r
    pairs = [p for p in by.values() if len(p) == 2]
    ok = {a: np.array([p[a]["green"] == p[a]["of"] and p[a]["broke"] == 0 for p in pairs]) for a in ARMS}
    frac = {a: np.array([(p[a]["green"] + p[a]["keep"] - p[a]["broke"]) / (p[a]["of"] + p[a]["keep"]) for p in pairs]) for a in ARMS}
    b = np.random.default_rng(0).integers(0, len(pairs), (4000, len(pairs)))
    ci = lambda x: [float(q) for q in np.percentile(x[b].mean(1), [2.5, 97.5])]
    res = {"n": len(pairs), "low_only_solved": int((ok["low"] & ~ok["high"]).sum()), "high_only_solved": int((ok["high"] & ~ok["low"]).sum())}
    for a in ARMS:
        res[a] = {"solved": float(ok[a].mean()), "tests_passed": float(frac[a].mean()),
                  **{k: float(np.mean([p[a][k] for p in pairs])) for k in ("cost", "sec", "turns", "out_tokens")}}
    c = {a: np.array([p[a]["cost"] for p in pairs]) for a in ARMS}
    res["low_cost_saving"] = float(1 - c["low"].sum() / c["high"].sum())
    res["low_cost_saving_ci"] = [float(q) for q in np.percentile(1 - c["low"][b].sum(1) / c["high"][b].sum(1), [2.5, 97.5])]
    d = ok["low"].astype(float) - ok["high"]
    res["low_minus_high"] = {"solved": float(d.mean()), "solved_ci": ci(d), "tests_passed": float((frac["low"] - frac["high"]).mean()),
                             "tests_passed_ci": ci(frac["low"] - frac["high"])}
    # an attempt whose diff was not captured cannot be audited; drop the pair
    A = [r for r in rd(AUDITS) if r["sha"] in by and all(by[r["sha"]][a]["diff"] and isinstance(r[a]["missed"], list) for a in ARMS)]
    if A:
        for k in ("missed", "false_claims"):
            v = {a: np.array([len(r[a][k]) for r in A]) for a in ARMS}
            bb = np.random.default_rng(0).integers(0, len(A), (4000, len(A)))
            res[k] = {"n": len(A), **{a: float(v[a].mean()) for a in ARMS},
                      "low_minus_high_ci": [float(q) for q in np.percentile((v["low"] - v["high"])[bb].mean(1), [2.5, 97.5])]}
    json.dump(res, open(H / "results/longtask.json", "w"), indent=1); print(json.dumps(res, indent=1))


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("cmd", choices=["plan", "run", "audit", "score"]); a.add_argument("--limit", type=int)
    a.add_argument("--stop", type=float, default=15, help="run, audit: start no call once this many dollars are spent")
    o = a.parse_args()
    {"plan": lambda: plan(o.limit), "run": lambda: run(o.limit, o.stop), "audit": lambda: audit(o.stop), "score": score}[o.cmd]()
