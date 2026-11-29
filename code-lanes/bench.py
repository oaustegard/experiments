#!/usr/bin/env python3
"""code-lanes benchmark (PLAN.md). Phases, each resumable (a result file on disk is skipped):

  solo    arm claude-solo: Sonnet (claude -p, no tools) writes a solution from the spec and the visible tests, up to 3 rounds,
          each later round shown the first visible failure of its previous code. No GPU.
  gen     lane samples for every task: 32 at thinking low and 16 at thinking off, one shared prompt. Run under one lease:
            python3 -m _lib.gpulease run --exclusive --name code-lanes -- env GPULEASE=0 python3 code-lanes/bench.py gen
  eval    run every candidate (and each claude-solo round) on the visible and hidden tests. CPU only.
  fix     arm lanes-fix: for a task whose pick fails a visible test, one Sonnet repair round on the closest candidate.
  report  scores, paired differences with bootstrap CIs, Claude tokens per solved task; writes results/counts.json.

Environment: CL_OUT (default code-lanes/out, ignored by git), CL_EMPTY, CL_MODEL (default sonnet), INKLING_WORKSPACE, INKLING_BATCH_BIN.
"""
import argparse, concurrent.futures as cf, importlib.util, json, os, random, re, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
TASKS = HERE / "tasks"
OUT = Path(os.environ.get("CL_OUT", HERE / "out"))
EMPTY = Path(os.environ.get("CL_EMPTY", OUT / "empty"))
RESULTS = HERE / "results"
MODEL = os.environ.get("CL_MODEL", "sonnet")
CLAUDE_OVERHEAD_TOKENS = 3535       # measured in transcript-lanes: a trivial `claude -p` call
N_LOW, N_OFF, MAX_ROUNDS = 32, 16, 3
SWEEP = (1, 4, 16, 32)

sys.path.insert(0, str(HERE))
import judge as J                   # noqa: E402


def task_ids():
    return sorted(p.name for p in TASKS.iterdir() if p.is_dir() and (p / "meta.json").exists())


def load(tid):
    d = TASKS / tid
    meta = json.loads((d / "meta.json").read_text())
    ext = "swift" if meta["language"] == "swift" else "py"
    return {"id": tid, "dir": d, "meta": meta, "lang": meta["language"], "ext": ext, "kind": meta["kind"],
            "spec": (d / "spec.md").read_text().strip(), "visible": (d / f"visible_tests.{ext}").read_text().strip()}


def base_prompt(t):
    """The one fixed prompt. Used unchanged for claude-solo round 1 and for every lane sample."""
    how = ("Your code is imported as the module `solution`; the tests use its public names directly."
           if t["lang"] == "python" else
           "Your file is compiled together with the test file as `solution.swift`: declare the function at top level, with no top-level statements and no @main.")
    return (f"Write {t['lang'].capitalize()} code that satisfies the specification below. It must pass the example tests shown.\n\n"
            f"# Specification\n\n{t['spec']}\n\n# Example tests\n\n```{t['lang']}\n{t['visible']}\n```\n\n{how}\n"
            f"Output only one ```{t['lang']} code block containing the complete solution file.")


def repair_prompt(t, code, res):
    return (base_prompt(t) + f"\n\n# A previous attempt\n\n```{t['lang']}\n{code}\n```\n\nIt passed {res.get('passed', 0)} of {res.get('total', 0)} example tests"
            + ("" if res.get("compiled", True) else " (it did not compile)") + f". First failure: {res.get('error', '')[:300]}\n"
            f"Output the corrected complete solution file as one ```{t['lang']} code block.")


FENCE = re.compile(r"```[ \t]*([A-Za-z0-9_+-]*)[^\n]*\n(.*?)```", re.S)


def extract_code(text, lang):
    """Fixed rule: the last fenced block labelled with the language; else the last fenced block; else empty (counts as failed)."""
    blocks = FENCE.findall(text or "")
    pref = [b for l, b in blocks if l.lower() in (lang, "py" if lang == "python" else lang)]
    pick = pref or [b for _, b in blocks]
    return pick[-1].strip("\n") if pick else ""


def score(t, code, which):
    if not code.strip():
        return {"compiled": False, "passed": 0, "total": 0, "all_pass": False, "error": "no code block"}
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / f"sol.{t['ext']}"
        p.write_text(code + "\n")
        fn = J.judge_swift if t["lang"] == "swift" else J.judge_python
        return fn(t["dir"], p, which, 20)


def claude(prompt, timeout=900):
    EMPTY.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    p = subprocess.run(["claude", "-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
                        "--model", MODEL, "--output-format", "json"],
                       input=prompt, capture_output=True, text=True, cwd=str(EMPTY), timeout=timeout)
    try:
        d = json.loads(p.stdout)
    except json.JSONDecodeError:
        return {"result": "", "error": (p.stderr or p.stdout)[-300:], "wall_s": round(time.time() - t0, 1), "input_tokens": 0, "output_tokens": 0}
    mu = d.get("modelUsage") or {}
    return {"result": d.get("result", ""), "cost_usd": d.get("total_cost_usd"), "wall_s": round(time.time() - t0, 1),
            "input_tokens": sum(m.get("inputTokens", 0) + m.get("cacheReadInputTokens", 0) + m.get("cacheCreationInputTokens", 0) for m in mu.values()),
            "output_tokens": sum(m.get("outputTokens", 0) for m in mu.values()), "is_error": d.get("is_error")}


def wj(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj))
    tmp.replace(path)


def pmap(fn, items, workers):
    with cf.ThreadPoolExecutor(workers) as ex:
        return list(ex.map(fn, items))


# ---------------------------------------------------------------- solo
def solo_one(tid):
    f = OUT / "solo" / f"{tid}.json"
    if f.exists():
        return
    t = load(tid)
    rounds, code, prompt = [], "", base_prompt(t)
    for k in range(MAX_ROUNDS):
        r = claude(prompt)
        code = extract_code(r.get("result", ""), t["lang"])
        vis = score(t, code, "visible")
        rounds.append({"code": code, "visible": vis, **{x: r.get(x) for x in ("input_tokens", "output_tokens", "wall_s", "cost_usd", "error")}})
        print(f"solo {tid} round {k + 1}: visible {vis['passed']}/{vis['total']} in={r.get('input_tokens')} out={r.get('output_tokens')}", flush=True)
        if vis["all_pass"]:
            break
        prompt = repair_prompt(t, code, vis)
    wj(f, {"id": tid, "rounds": rounds, "final_code": code})


def phase_solo(a):
    ids = a.tasks or task_ids()
    pmap(solo_one, ids, a.workers)


# ---------------------------------------------------------------- gen
def load_server():
    spec = importlib.util.spec_from_file_location("srv", ROOT / "inkling-fact-forwarding" / "tooling" / "inkling_batch_mcp.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def phase_gen(a):
    srv = load_server()
    for tid in a.tasks or task_ids():
        f = OUT / "gen" / f"{tid}.json"
        if f.exists():
            continue
        t = load(tid)
        prompt, res = base_prompt(t), {"id": tid}
        for mode, n, cap in (("low", N_LOW, 6000), ("off", N_OFF, 2048)):
            sp = srv._sampling({"thinking": mode, "max_tokens": cap, "seed": 11, "temperature": 1.0, "deadline_s": 900})
            rows, _s, meta = srv.run_engine([prompt], sp, shared_n=n)
            res[mode] = {"samples": [{"content": r.get("content", ""), "finish": r.get("finish"), "gen_tokens": r.get("gen_tokens")} for r in rows],
                         "wall_s": meta.get("wall_s"), "gen_tokens": meta.get("gen_tokens"), "prompt_tokens": meta.get("prompt_tokens")}
        wj(f, res)
        print(f"gen {tid}: low {res['low']['wall_s']}s {res['low']['gen_tokens']} tok; off {res['off']['wall_s']}s {res['off']['gen_tokens']} tok", flush=True)


# ---------------------------------------------------------------- eval
def eval_task(tid):
    f = OUT / "eval" / f"{tid}.json"
    have_gen, have_solo = (OUT / "gen" / f"{tid}.json").exists(), (OUT / "solo" / f"{tid}.json").exists()
    if f.exists():
        ex = json.loads(f.read_text())
        if ("low" in ex or not have_gen) and ("solo" in ex or not have_solo):
            return                       # nothing new to score
    t, out = load(tid), {"id": tid}
    gen = json.loads((OUT / "gen" / f"{tid}.json").read_text()) if have_gen else None
    if gen:
        for mode in ("low", "off"):
            cands = []
            for s in gen[mode]["samples"]:
                code = extract_code(s["content"], t["lang"])
                cands.append({"code": code, "finish": s["finish"], "vis": score(t, code, "visible"), "hid": score(t, code, "hidden")})
            out[mode] = cands
    solo = OUT / "solo" / f"{tid}.json"
    if solo.exists():
        s = json.loads(solo.read_text())
        out["solo"] = [{"vis": r["visible"], "hid": score(t, r["code"], "hidden")} for r in s["rounds"]]
    wj(f, out)
    print(f"eval {tid} done", flush=True)


def phase_eval(a):
    pmap(eval_task, a.tasks or task_ids(), a.workers)


# ---------------------------------------------------------------- selection and fix
def pick(cands, n):
    """First of the first n candidates that passes every visible test; else the one passing most (ties: lowest index)."""
    c = cands[:n]
    for i, x in enumerate(c):
        if x["vis"]["all_pass"]:
            return i, True
    best = max(range(len(c)), key=lambda i: (c[i]["vis"]["passed"], -i))
    return best, False


def fix_one(args):
    tid, n = args
    f = OUT / "fix" / f"{tid}.n{n}.json"
    if f.exists():
        return
    ev = json.loads((OUT / "eval" / f"{tid}.json").read_text())
    i, ok = pick(ev["low"], n)
    c = ev["low"][i]
    res = {"id": tid, "n": n, "pick": i, "pick_visible_pass": ok, "pick_hidden_pass": c["hid"]["all_pass"], "repaired": False}
    if not ok:
        t = load(tid)
        r = claude(repair_prompt(t, c["code"], c["vis"]))
        code = extract_code(r.get("result", ""), t["lang"])
        res.update({"repaired": True, "input_tokens": r.get("input_tokens"), "output_tokens": r.get("output_tokens"), "wall_s": r.get("wall_s"),
                    "vis": score(t, code, "visible"), "hid": score(t, code, "hidden")})
        print(f"fix {tid} n={n}: repaired, visible {res['vis']['passed']}/{res['vis']['total']} hidden_pass={res['hid']['all_pass']}", flush=True)
    wj(f, res)


def phase_fix(a):
    jobs = [(tid, n) for tid in (a.tasks or task_ids()) for n in (4, 16)]
    pmap(fix_one, jobs, a.workers)


# ---------------------------------------------------------------- report
def boot(diffs, reps=10000, seed=0):
    rnd = random.Random(seed)
    s = sorted(sum(rnd.choices(diffs, k=len(diffs))) for _ in range(reps))
    return [s[int(reps * 0.025)], s[int(reps * 0.975) - 1]]


def phase_report(a):
    ids = task_ids()
    meta = {tid: load(tid) for tid in ids}
    ev = {tid: json.loads((OUT / "eval" / f"{tid}.json").read_text()) for tid in ids}
    solved = {}                                  # arm -> {tid: 0/1}
    tokens = {}                                  # arm -> {tid: (in, out, calls)}
    solved["claude-solo"] = {tid: int(ev[tid]["solo"][-1]["hid"]["all_pass"]) for tid in ids}
    tokens["claude-solo"] = {}
    for tid in ids:
        s = json.loads((OUT / "solo" / f"{tid}.json").read_text())
        tokens["claude-solo"][tid] = (sum(r["input_tokens"] or 0 for r in s["rounds"]), sum(r["output_tokens"] or 0 for r in s["rounds"]), len(s["rounds"]))
    for mode in ("low", "off"):
        for n in SWEEP if mode == "low" else (16,):
            arm = f"lanes-only-{mode}-n{n}"
            solved[arm] = {}
            for tid in ids:
                i, _ = pick(ev[tid][mode], n)
                solved[arm][tid] = int(ev[tid][mode][i]["hid"]["all_pass"])
    for n in (4, 16):
        arm = f"lanes-fix-n{n}"
        solved[arm], tokens[arm] = {}, {}
        for tid in ids:
            fx = json.loads((OUT / "fix" / f"{tid}.n{n}.json").read_text())
            solved[arm][tid] = int(fx["hid"]["all_pass"] if fx["repaired"] else fx["pick_hidden_pass"])
            tokens[arm][tid] = (fx.get("input_tokens") or 0, fx.get("output_tokens") or 0, 1 if fx["repaired"] else 0)
    kinds = {"spec_py": [t for t in ids if meta[t]["kind"] == "spec" and meta[t]["lang"] == "python"],
             "hidden_requirement": [t for t in ids if meta[t]["kind"] == "hidden_requirement"],
             "swift": [t for t in ids if meta[t]["lang"] == "swift"]}
    arms = {}
    base = solved["claude-solo"]
    for arm, per in solved.items():
        e = {"solved": sum(per.values()), "of": len(ids), "by_kind": {k: sum(per[t] for t in v) for k, v in kinds.items()}, "per_task": per}
        if arm != "claude-solo":
            d = [per[t] - base[t] for t in ids]
            e["vs_claude_solo"] = {"total_diff": sum(d), "ci95": boot(d), "better": sum(x > 0 for x in d), "worse": sum(x < 0 for x in d)}
        if arm in tokens:
            tk = tokens[arm]
            calls = sum(v[2] for v in tk.values())
            e["claude"] = {"calls": calls, "input_total": sum(v[0] for v in tk.values()), "output_total": sum(v[1] for v in tk.values()),
                           "input_payload_total": sum(v[0] for v in tk.values()) - CLAUDE_OVERHEAD_TOKENS * calls,
                           "per_task_input_mean": round(sum(v[0] for v in tk.values()) / len(ids)), "per_task_output_mean": round(sum(v[1] for v in tk.values()) / len(ids)),
                           "output_per_solved": round(sum(v[1] for v in tk.values()) / max(1, sum(per.values()))),
                           "input_per_solved": round(sum(v[0] for v in tk.values()) / max(1, sum(per.values())))}
        arms[arm] = e
    # candidate-level facts
    cand = {}
    for mode, ns in (("low", N_LOW), ("off", N_OFF)):
        anyvis = sum(any(c["vis"]["all_pass"] for c in ev[t][mode]) for t in ids)
        firstvis = [(pick(ev[t][mode], 16 if mode == "low" else 16)) for t in ids]
        passers = [(t, ev[t][mode][i]) for t, (i, ok) in zip(ids, firstvis) if ok]
        cand[mode] = {"tasks_with_a_visible_passer_in_" + str(ns): anyvis,
                      "first_passer_n16_tasks": len(passers),
                      "first_passer_hidden_fail": sum(not c["hid"]["all_pass"] for _, c in passers),
                      "candidates": len(ids) * ns,
                      "visible_pass_rate": round(sum(c["vis"]["all_pass"] for t in ids for c in ev[t][mode]) / (len(ids) * ns), 3),
                      "hidden_pass_rate": round(sum(c["hid"]["all_pass"] for t in ids for c in ev[t][mode]) / (len(ids) * ns), 3),
                      "visible_pass_hidden_fail_rate_of_visible_passers": None}
        vp = [c for t in ids for c in ev[t][mode] if c["vis"]["all_pass"]]
        cand[mode]["visible_pass_hidden_fail_rate_of_visible_passers"] = round(sum(not c["hid"]["all_pass"] for c in vp) / max(1, len(vp)), 3)
        cand[mode]["no_code_block"] = sum(1 for t in ids for c in ev[t][mode] if not c["code"].strip())
        cand[mode]["cut_off_lanes"] = sum(1 for t in ids for c in ev[t][mode] if c["finish"] == "length")
    gens = {mode: {"wall_s_total": round(sum((json.loads((OUT / "gen" / f"{t}.json").read_text())[mode]["wall_s"] or 0) for t in ids), 1),
                   "gen_tokens_total": sum((json.loads((OUT / "gen" / f"{t}.json").read_text())[mode]["gen_tokens"] or 0) for t in ids)} for mode in ("low", "off")}
    # repair effects (lanes-fix-n16)
    rep = {}
    for n in (4, 16):
        r = [json.loads((OUT / "fix" / f"{t}.n{n}.json").read_text()) for t in ids]
        rr = [x for x in r if x["repaired"]]
        rep[f"n{n}"] = {"tasks_repaired": len(rr), "repair_visible_pass": sum(x["vis"]["all_pass"] for x in rr),
                        "repair_hidden_pass": sum(x["hid"]["all_pass"] for x in rr),
                        "pick_already_visible_pass_but_hidden_fail": sum(1 for x in r if x["pick_visible_pass"] and not x["pick_hidden_pass"])}
    RESULTS.mkdir(exist_ok=True)
    out = {"tasks": len(ids), "arms": arms, "candidates": cand, "gen": gens, "repair": rep, "claude_overhead_tokens": CLAUDE_OVERHEAD_TOKENS}
    wj(RESULTS / "counts.json", out)
    for arm, e in arms.items():
        print(arm, e["solved"], "/", e["of"], e["by_kind"], e.get("vs_claude_solo", ""), e.get("claude", ""))
    print(json.dumps({"candidates": cand, "gen": gens, "repair": rep}, indent=1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("phase", choices=("solo", "gen", "eval", "fix", "report"))
    ap.add_argument("--tasks", nargs="*")
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    {"solo": phase_solo, "gen": phase_gen, "eval": phase_eval, "fix": phase_fix, "report": phase_report}[a.phase](a)


if __name__ == "__main__":
    main()
