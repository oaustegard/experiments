#!/usr/bin/env python3
"""code-lanes Haiku round: the same 60 tasks, prompt, extraction and judge as bench.py, with Claude Haiku 5.5
(`claude -p --model haiku --effort low`, no tools) in place of the Inkling lanes.

  gen     16 independent Haiku samples per task (the lanes analogue; N=1/4/16 are nested prefixes)
  solo    haiku-solo: bench.py's claude-solo protocol (up to 3 rounds on visible failures) with Haiku
  eval    score every sample and solo round on visible and hidden tests
  report  results/haiku_counts.json, with paired differences against Sonnet claude-solo and the Inkling arms
          read from results/counts.json

Environment: CL_OUT (default code-lanes/out-haiku, ignored), HK_EFFORT (default low), HK_N (default 16).
Swift tasks need swiftc on PATH.
"""
import argparse, json, os, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ.setdefault("CL_OUT", str(HERE / "out-haiku"))
os.environ["CL_MODEL"] = "haiku"
sys.path.insert(0, str(HERE))
import bench as B                    # noqa: E402

EFFORT = os.environ.get("HK_EFFORT", "low")
N = int(os.environ.get("HK_N", "16"))
SWEEP = (1, 4, 16)
OUT = B.OUT


def claude(prompt, timeout=900):
    """bench.claude plus --effort, and cost and thinking tokens kept. A failed call returns result '' with error set."""
    B.EMPTY.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    try:
        p = subprocess.run(["claude", "-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
                            "--model", "haiku", "--effort", EFFORT, "--output-format", "json"],
                           input=prompt, capture_output=True, text=True, cwd=str(B.EMPTY), timeout=timeout)
        d = json.loads(p.stdout)
    except (json.JSONDecodeError, subprocess.TimeoutExpired) as e:
        return {"result": "", "error": str(e)[-300:], "wall_s": round(time.time() - t0, 1), "input_tokens": None, "output_tokens": None, "cost_usd": None}
    mu = d.get("modelUsage") or {}
    return {"result": d.get("result", ""), "cost_usd": d.get("total_cost_usd"), "wall_s": round(time.time() - t0, 1),
            "input_tokens": sum(m.get("inputTokens", 0) + m.get("cacheReadInputTokens", 0) + m.get("cacheCreationInputTokens", 0) for m in mu.values()),
            "output_tokens": sum(m.get("outputTokens", 0) for m in mu.values()),
            "stop_reason": d.get("stop_reason"), "is_error": d.get("is_error"), "error": None if not d.get("is_error") else d.get("result", "")[-300:]}


B.claude = claude                    # solo_one and fix_one call B.claude


def gen_one(args):
    tid, k = args
    f = OUT / "gen" / tid / f"{k:02d}.json"
    if f.exists():
        return
    t = B.load(tid)
    r = claude(B.base_prompt(t))
    if r.get("error") and not r.get("result"):
        print(f"gen {tid}#{k} FAILED: {r['error'][:120]}", flush=True)
        return                       # not written: a rerun retries it
    B.wj(f, r)


def phase_gen(a):
    jobs = [(tid, k) for tid in (a.tasks or B.task_ids()) for k in range(N)]
    done = [0]
    def run(j):
        gen_one(j)
        done[0] += 1
        if done[0] % 50 == 0:
            print(f"gen {done[0]}/{len(jobs)}", flush=True)
    B.pmap(run, jobs, a.workers)


def phase_solo(a):
    B.pmap(B.solo_one, a.tasks or B.task_ids(), a.workers)


def eval_one(tid):
    f = OUT / "eval" / f"{tid}.json"
    if f.exists():
        return
    t, out = B.load(tid), {"id": tid, "haiku": []}
    for k in range(N):
        g = OUT / "gen" / tid / f"{k:02d}.json"
        if not g.exists():
            print(f"eval {tid}: sample {k} missing, skipped task", flush=True)
            return
        r = json.loads(g.read_text())
        code = B.extract_code(r["result"], t["lang"])
        out["haiku"].append({"code": code, "vis": B.score(t, code, "visible"), "hid": B.score(t, code, "hidden"),
                             "output_tokens": r.get("output_tokens"), "cost_usd": r.get("cost_usd"), "wall_s": r.get("wall_s")})
    s = OUT / "solo" / f"{tid}.json"
    if s.exists():
        sd = json.loads(s.read_text())
        out["solo"] = [{"vis": x["visible"], "hid": B.score(t, x["code"], "hidden"), "cost_usd": x.get("cost_usd"),
                        "input_tokens": x.get("input_tokens"), "output_tokens": x.get("output_tokens")} for x in sd["rounds"]]
    B.wj(f, out)
    print(f"eval {tid} done", flush=True)


def phase_eval(a):
    B.pmap(eval_one, a.tasks or B.task_ids(), a.workers)


def phase_report(a):
    ids = B.task_ids()
    ev = {t: json.loads((OUT / "eval" / f"{t}.json").read_text()) for t in ids}
    meta = {t: B.load(t) for t in ids}
    prior = json.loads((B.RESULTS / "counts.json").read_text())["arms"]
    kinds = {"spec_py": [t for t in ids if meta[t]["kind"] == "spec" and meta[t]["lang"] == "python"],
             "hidden_requirement": [t for t in ids if meta[t]["kind"] == "hidden_requirement"],
             "swift": [t for t in ids if meta[t]["lang"] == "swift"]}
    solved = {f"haiku-n{n}": {t: int(ev[t]["haiku"][B.pick(ev[t]["haiku"], n)[0]]["hid"]["all_pass"]) for t in ids} for n in SWEEP}
    if all("solo" in ev[t] for t in ids):
        solved["haiku-solo"] = {t: int(ev[t]["solo"][-1]["hid"]["all_pass"]) for t in ids}
    refs = {"claude-solo": prior["claude-solo"]["per_task"], "lanes-only-low-n16": prior["lanes-only-low-n16"]["per_task"],
            "lanes-only-low-n4": prior["lanes-only-low-n4"]["per_task"]}
    arms = {}
    for arm, per in solved.items():
        e = {"solved": sum(per.values()), "of": len(ids), "by_kind": {k: sum(per[t] for t in v) for k, v in kinds.items()}, "per_task": per}
        for rn, rp in refs.items():
            d = [per[t] - rp[t] for t in ids]
            e[f"vs_{rn}"] = {"total_diff": sum(d), "ci95": B.boot(d), "better": sum(x > 0 for x in d), "worse": sum(x < 0 for x in d)}
        arms[arm] = e
    allc = [c for t in ids for c in ev[t]["haiku"]]
    vp = [c for c in allc if c["vis"]["all_pass"]]
    cand = {"candidates": len(allc), "visible_pass_rate": round(len(vp) / len(allc), 3),
            "hidden_pass_rate": round(sum(c["hid"]["all_pass"] for c in allc) / len(allc), 3),
            "visible_pass_hidden_fail_rate_of_visible_passers": round(sum(not c["hid"]["all_pass"] for c in vp) / max(1, len(vp)), 3),
            "no_code_block": sum(1 for c in allc if not c["code"].strip()),
            "tasks_with_a_visible_passer": sum(any(c["vis"]["all_pass"] for c in ev[t]["haiku"]) for t in ids),
            "tasks_with_a_hidden_passer": sum(any(c["hid"]["all_pass"] for c in ev[t]["haiku"]) for t in ids),
            # expected solved if the pick were a uniformly random visible passer (else the first-pass rule)
            "random_visible_passer_expected_solved": round(sum(
                (sum(c["hid"]["all_pass"] for c in ev[t]["haiku"] if c["vis"]["all_pass"]) / max(1, sum(c["vis"]["all_pass"] for c in ev[t]["haiku"])))
                if any(c["vis"]["all_pass"] for c in ev[t]["haiku"]) else ev[t]["haiku"][B.pick(ev[t]["haiku"], N)[0]]["hid"]["all_pass"]
                for t in ids), 2)}
    cost = {"gen_cost_usd": round(sum(c["cost_usd"] or 0 for c in allc), 4),
            "gen_cost_per_sample_usd": round(sum(c["cost_usd"] or 0 for c in allc) / len(allc), 5),
            "gen_output_tokens_total": sum(c["output_tokens"] or 0 for c in allc),
            "gen_wall_s_per_sample_mean": round(sum(c["wall_s"] or 0 for c in allc) / len(allc), 1)}
    for n in SWEEP:
        cost[f"haiku-n{n}_cost_usd"] = round(sum(c["cost_usd"] or 0 for t in ids for c in ev[t]["haiku"][:n]), 4)
    if "haiku-solo" in solved:
        cost["haiku-solo_cost_usd"] = round(sum(r["cost_usd"] or 0 for t in ids for r in ev[t]["solo"]), 4)
        cost["haiku-solo_rounds"] = sum(len(ev[t]["solo"]) for t in ids)
    out = {"tasks": len(ids), "model": "claude-haiku-5-5", "effort": EFFORT, "n": N, "arms": arms, "candidates": cand, "cost": cost}
    B.wj(B.RESULTS / "haiku_counts.json", out)
    for arm, e in arms.items():
        print(arm, e["solved"], e["by_kind"], {k: v for k, v in e.items() if k.startswith("vs_")})
    print(json.dumps({"candidates": cand, "cost": cost}, indent=1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("phase", choices=("gen", "solo", "eval", "report"))
    ap.add_argument("--tasks", nargs="*")
    ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args()
    {"gen": phase_gen, "solo": phase_solo, "eval": phase_eval, "report": phase_report}[a.phase](a)


if __name__ == "__main__":
    main()
