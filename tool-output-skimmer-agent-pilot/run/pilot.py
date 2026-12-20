"""Three-arm agent pilot: the same one-bug repo, solved by a headless Claude Code agent whose only tool is
run/mcp_tos.py's `run`, under each output policy (uncapped, head-only flat cap, skimmer).

    python3 run/pilot.py --arms uncapped,cap,skim --reps 5 --model sonnet --budgets 7000,2000

Each run gets a fresh copy of base/ in a temp directory (outside this repo, so no CLAUDE.md is discovered) as
the agent's cwd, with the MCP config in a separate temp directory so the agent cannot read its arm,
built-in tools off (--tools ""), only this MCP server (--strict-mcp-config), skills and slash commands off,
and no user settings or plugin dirs (the hub's mods, such as effort-escalator, otherwise load in the child).
Solved = `python3 -m pytest -q` exits 0 afterwards with tests/test_median.py byte-identical to base/.
Writes runs/<arm>-b<budget>-r<k>.json per run (cost, tokens, turns, tool-call log, solved; gitignored) and
results/summary.json (per-cell means and the runs without their tool logs).
"""
import argparse, hashlib, json, os, shutil, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
BASE, SERVER, RUNS = HERE / "base", HERE / "run" / "mcp_tos.py", HERE / "runs"
PROMPT = ("This repository's test suite fails. Fix the bug in the library code so that `python3 -m pytest -q` passes. "
          "Do not change the tests. Your one tool, `run`, runs a shell command in the repository root; "
          "use it to read, edit and test files.")


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def one(arm, rep, model, budget, max_turns):
    tag = f"{arm}-b{budget}-r{rep}"
    work = Path(tempfile.mkdtemp(prefix="tos-"))          # neutral name: the agent sees its cwd
    repo = work / "repo"
    shutil.copytree(BASE, repo, ignore=shutil.ignore_patterns(".pytest_cache", "__pycache__"))
    log = RUNS / f"{tag}.tools.jsonl"
    log.unlink(missing_ok=True)
    cfgdir = Path(tempfile.mkdtemp(prefix="tos-cfg-"))   # kept apart from the repo: pilot 0's agent cd'd up and read it
    cfg = cfgdir / "mcp.json"
    cfg.write_text(json.dumps({"mcpServers": {"tos": {"command": sys.executable, "args": [str(SERVER)],
        "env": {"ARM": arm, "ARM_DIR": str(repo), "TOS_LOG": str(log), "TOS_BUDGET": str(budget)}}}}))
    cmd = ["claude", "-p", PROMPT, "--model", model, "--output-format", "json", "--max-turns", str(max_turns),
           "--mcp-config", str(cfg), "--strict-mcp-config", "--tools", "", "--allowedTools", "mcp__tos__run",
           "--setting-sources", "local", "--disable-slash-commands", "--no-session-persistence"]
    t0 = time.time()
    env = {k: v for k, v in os.environ.items() if k != "CLAUDE_CODE_PLUGIN_DIRS"}   # no local mods in the agent
    p = subprocess.run(cmd, cwd=repo, env=env, capture_output=True, text=True, timeout=1800)
    wall = time.time() - t0
    try:
        res = json.loads(p.stdout)
    except json.JSONDecodeError:
        res = {"parse_error": p.stdout[-2000:], "stderr": p.stderr[-2000:]}
    t = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider"], cwd=repo, capture_output=True, text=True)
    tests_intact = sha(repo / "tests/test_median.py") == sha(BASE / "tests/test_median.py")
    calls = [json.loads(l) for l in log.read_text().splitlines()] if log.exists() else []
    u = res.get("usage") or {}
    rec = {"arm": arm, "rep": rep, "model": model, "budget": budget, "wall_s": round(wall, 1),
           "solved": t.returncode == 0 and tests_intact, "pytest_rc": t.returncode, "tests_intact": tests_intact,
           "cost_usd": res.get("total_cost_usd"), "num_turns": res.get("num_turns"), "is_error": res.get("is_error"),
           "subtype": res.get("subtype"), "input_tokens": u.get("input_tokens"), "output_tokens": u.get("output_tokens"),
           "cache_read_tokens": u.get("cache_read_input_tokens"), "cache_write_tokens": u.get("cache_creation_input_tokens"),
           "model_usage": res.get("modelUsage"), "tool_calls": len(calls),
           "tool_raw_chars": sum(c["raw_chars"] for c in calls), "tool_out_chars": sum(c["out_chars"] for c in calls),
           "calls": calls, "result": (res.get("result") or "")[:1500], "rc": p.returncode,
           "stderr_tail": p.stderr[-800:] if p.returncode else ""}
    (RUNS / f"{tag}.json").write_text(json.dumps(rec, indent=1))
    shutil.rmtree(work, ignore_errors=True); shutil.rmtree(cfgdir, ignore_errors=True)
    return rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arms", default="uncapped,cap,skim")
    ap.add_argument("--reps", type=int, default=1)
    ap.add_argument("--start", type=int, default=1, help="first rep index (resume)")
    ap.add_argument("--model", default="sonnet")
    ap.add_argument("--budgets", default="7000", help="comma-separated TOS_BUDGET values, characters")
    ap.add_argument("--max-turns", type=int, default=40)
    a = ap.parse_args()
    RUNS.mkdir(exist_ok=True)
    for rep in range(a.start, a.start + a.reps):          # interleave arms so drift over time hits each arm alike
        for budget in map(int, a.budgets.split(",")):
            for arm in a.arms.split(","):
                if (RUNS / f"{arm}-b{budget}-r{rep}.json").exists():
                    continue                                # checkpoint: one file per finished run
                r = one(arm, rep, a.model, budget, a.max_turns)
                print(json.dumps({k: r[k] for k in ("arm", "budget", "rep", "solved", "cost_usd", "num_turns",
                                                    "tool_calls", "tool_raw_chars", "tool_out_chars", "wall_s")}), flush=True)
    summarize()


def summarize():
    """results/summary.json: per (budget, arm) means, plus each run without its raw tool log."""
    import statistics as st
    recs = [json.loads(p.read_text()) for p in sorted(RUNS.glob("*-b*-r*.json"))]
    cells = {}
    for r in recs:
        cells.setdefault(f"b{r['budget']}/{r['arm']}", []).append(r)
    summ = {}
    for k, rs in sorted(cells.items()):
        c = [r["cost_usd"] or 0 for r in rs]
        summ[k] = {"n": len(rs), "solved": sum(r["solved"] for r in rs), "cost_usd_mean": round(st.mean(c), 4),
                   "cost_usd_sd": round(st.stdev(c), 4) if len(c) > 1 else None,
                   "turns_mean": st.mean(r["num_turns"] or 0 for r in rs),
                   "tool_calls_mean": st.mean(r["tool_calls"] for r in rs),
                   "bound_calls": sum(sum(c["raw_chars"] > r["budget"] for c in r["calls"]) for r in rs),
                   "max_raw_chars": max((c["raw_chars"] for r in rs for c in r["calls"]), default=0),
                   "solve_cost_usd_total": round(sum(c), 4),
                   "tool_raw_chars_mean": st.mean(r["tool_raw_chars"] for r in rs),
                   "tool_out_chars_mean": st.mean(r["tool_out_chars"] for r in rs)}
    out = HERE / "results"; out.mkdir(exist_ok=True)
    runs = [{k: v for k, v in r.items() if k not in ("calls", "model_usage")} for r in recs]
    three_call = {k: sum(r["tool_calls"] == 3 for r in rs) for k, rs in cells.items()}
    (out / "summary.json").write_text(json.dumps({"n_runs": len(recs), "solved": sum(r["solved"] for r in recs),
        "total_cost_usd": round(sum(r["cost_usd"] or 0 for r in recs), 4), "three_call_runs": three_call,
        "cells": summ, "runs": runs}, indent=1))
    print(json.dumps(summ, indent=1))


if __name__ == "__main__":
    if sys.argv[1:] == ["--summarize"]:
        summarize()
    else:
        main()
