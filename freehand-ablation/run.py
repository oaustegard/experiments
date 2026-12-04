#!/usr/bin/env python3
"""Stock Claude Code vs a FreeHand-style bare harness, same model, same tasks.

    POLYGLOT_ROOT=/path/to/polyglot-benchmark python3 run.py run --reps 3
    python3 run.py summary

Both arms run `claude -p` on the same model and effort. They differ only in the
harness: `stock` keeps Claude Code's system prompt and default tools; `bare`
replaces the system prompt with FreeHand's (bare_prompt.md) and offers only
Bash. Each run is graded from a pristine copy of the exercise with only the
solution files overlaid (grader from ../harness-bench). Checkpointed per run in
results/runs.jsonl, so a rerun resumes.
"""
import argparse, json, math, os, random, shutil, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "harness-bench" / "harness"))
import bench  # noqa: E402  (ex_dir, solution_files, test_files, instructions, LANGS, EXTRA_HIDE)

WORK = Path(os.environ.get("FHA_WORK", "/tmp/fha-work"))  # outside any repo: no CLAUDE.md, no .git above
MODEL = "claude-opus-5-5"
EFFORT = "high"
COMMON = ["--model", MODEL, "--effort", EFFORT, "--setting-sources", "",
          "--strict-mcp-config", "--permission-mode", "bypassPermissions",
          "--output-format", "stream-json", "--verbose", "--max-budget-usd", "5"]
ARMS = {
    "stock": [],
    "bare": ["--tools", "Bash", "--system-prompt-file", str(HERE / "bare_prompt.md")],
}
TEST_CMD = {"python": "python3 -m pytest", "go": "go test ./...",
            "rust": "cargo test -- --include-ignored"}

PROMPT = """# Task: {task} ({lang})

Working directory: {wd}

Implement the exercise below in the file(s):
  {sol}

## Instructions

{instr}

## Grading

A hidden test suite, not present in the directory, will be run against your
file(s) with `{cmd}`. It uses the public names and signatures the stub declares
exactly as written, so keep them. Only the file(s) named above are graded;
anything else you create is ignored.
"""

lock = threading.Lock()


def prepare(lang, task, wd):
    if wd.exists():
        shutil.rmtree(wd)
    shutil.copytree(bench.ex_dir(lang, task), wd)
    shutil.rmtree(wd / ".meta", ignore_errors=True)
    for tf in bench.test_files(lang, task):
        (wd / tf).unlink(missing_ok=True)
    for pat in bench.EXTRA_HIDE.get(lang, []):
        for p in list(wd.glob(pat)):
            shutil.rmtree(p, ignore_errors=True) if p.is_dir() else p.unlink()


def grade(lang, task, wd, gd):
    """Pristine tree + solution overlay; same logic as bench.cmd_grade."""
    if gd.exists():
        shutil.rmtree(gd)
    shutil.copytree(bench.ex_dir(lang, task), gd)
    sols = bench.solution_files(lang, task)
    for s in sols:
        if (wd / s).exists():
            shutil.copy2(wd / s, gd / s)
    stray = []
    for p in wd.rglob("*"):
        if not p.is_file() or any(x in p.parts for x in ("target", "_target", "__pycache__", ".pytest_cache")):
            continue
        rel = str(p.relative_to(wd))
        if rel in sols:
            continue
        orig = bench.ex_dir(lang, task) / rel
        if not orig.exists() or orig.read_bytes() != p.read_bytes():
            stray.append(rel)
    spec = bench.LANGS[lang]
    env = dict(os.environ, GOFLAGS="-mod=mod", GOPATH="/tmp/gopath",
               CARGO_TARGET_DIR=str(gd / "_target"))
    try:
        r = subprocess.run(spec["cmd"], cwd=gd, capture_output=True, text=True,
                           timeout=spec["timeout"], env=env)
        ok, out = r.returncode == 0, r.stdout + r.stderr
    except subprocess.TimeoutExpired:
        ok, out = False, f"TIMEOUT after {spec['timeout']}s"
    shutil.rmtree(gd, ignore_errors=True)
    return ok, stray, out[-3000:]


def parse(transcript):
    init, result, tools = {}, {}, {}
    for line in transcript.read_text().splitlines():
        try:
            d = json.loads(line)
        except json.JSONDecodeError:
            continue
        if d.get("type") == "system" and d.get("subtype") == "init":
            init = d
        elif d.get("type") == "result":
            result = d
        elif d.get("type") == "assistant":
            for c in d.get("message", {}).get("content", []):
                if c.get("type") == "tool_use":
                    tools[c["name"]] = tools.get(c["name"], 0) + 1
    u = result.get("usage") or {}
    return dict(
        n_tools_offered=len(init.get("tools", [])) if init else None,
        model=init.get("model") if init else None,
        subtype=result.get("subtype"), is_error=result.get("is_error"),
        cost_usd=result.get("total_cost_usd"), turns=result.get("num_turns"),
        duration_ms=result.get("duration_ms"),
        input_tokens=u.get("input_tokens"), cache_read=u.get("cache_read_input_tokens"),
        cache_write=u.get("cache_creation_input_tokens"), output_tokens=u.get("output_tokens"),
        tool_calls=tools, final=(result.get("result") or "")[:600])


def one(job, timeout, out):
    lang, task, arm, rep = job["lang"], job["task"], job["arm"], job["rep"]
    key = f"{arm}/r{rep}/{lang}/{task}"
    base = WORK / f"{arm}-r{rep}"
    wd = base / lang / task
    prepare(lang, task, wd)
    sols = bench.solution_files(lang, task)
    prompt = PROMPT.format(task=task, lang=lang, wd=wd, sol="\n  ".join(sols),
                           instr=bench.instructions(lang, task), cmd=TEST_CMD[lang])
    tr = base / f"{lang}__{task}.jsonl"
    env = {k: v for k, v in os.environ.items() if k != "CLAUDE_CODE_PLUGIN_DIRS"}  # no local mods in either arm
    t0 = time.time()
    with open(tr, "w") as f:
        try:
            p = subprocess.run(["claude", "-p", *COMMON, *ARMS[arm], prompt], cwd=wd, env=env,
                               stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.PIPE,
                               text=True, timeout=timeout)
            rc, err = p.returncode, p.stderr[-1500:]
        except subprocess.TimeoutExpired:
            rc, err = None, f"TIMEOUT after {timeout}s"
    wall = round(time.time() - t0, 1)
    rec = dict(key=key, lang=lang, task=task, arm=arm, rep=rep, rc=rc, wall_s=wall,
               stderr=err if rc != 0 else "", **parse(tr))
    ok, stray, gout = grade(lang, task, wd, base / "_graded" / lang / task)
    rec.update(passed=ok, stray=stray, grade_tail=gout if not ok else "")
    with lock:
        with open(out, "a") as f:
            f.write(json.dumps(rec) + "\n")
        print(f"{'PASS' if ok else 'FAIL'} {key}  ${rec['cost_usd']}  turns={rec['turns']}  "
              f"{wall}s  tools={rec['tool_calls']}", flush=True)
    return rec


def cmd_run(a):
    tasks = json.loads(Path(a.tasks).read_text())
    out = Path(a.out)
    done = set()
    if out.exists():
        done = {json.loads(l)["key"] for l in out.read_text().splitlines() if l.strip()}
    rng = random.Random(20261204)
    jobs = []
    for rep in range(1, a.reps + 1):
        for t in tasks:
            arms = list(ARMS)
            rng.shuffle(arms)  # interleave so neither arm runs systematically first
            for arm in arms:
                if f"{arm}/r{rep}/{t['lang']}/{t['task']}" not in done:
                    jobs.append(dict(t, arm=arm, rep=rep))
    print(f"{len(jobs)} runs to do ({len(done)} already done)", flush=True)
    with ThreadPoolExecutor(a.concurrency) as ex:
        list(ex.map(lambda j: one(j, a.timeout, out), jobs))
    print("ALL DONE", flush=True)


def mcnemar_exact(b, c):
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    p = sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n
    return min(1.0, 2 * p)


def cmd_summary(a):
    recs = [json.loads(l) for l in Path(a.out).read_text().splitlines() if l.strip()]
    by = {}
    for r in recs:
        by.setdefault(r["arm"], {})[(r["rep"], r["lang"], r["task"])] = r
    summ = {"arms": {}}
    for arm, rs in by.items():
        v = list(rs.values())
        med = lambda k: sorted(x[k] for x in v if x.get(k) is not None)[len(v) // 2] if v else None
        summ["arms"][arm] = dict(
            n=len(v), passed=sum(x["passed"] for x in v),
            cost_total=round(sum(x["cost_usd"] or 0 for x in v), 3),
            cost_median=med("cost_usd"), turns_median=med("turns"),
            wall_median_s=med("wall_s"), output_tokens_total=sum(x["output_tokens"] or 0 for x in v),
            errors=sum(1 for x in v if x["rc"] != 0 or x["is_error"]))
    if {"stock", "bare"} <= by.keys():
        keys = sorted(set(by["stock"]) & set(by["bare"]))
        b = sum(1 for k in keys if by["stock"][k]["passed"] and not by["bare"][k]["passed"])
        c = sum(1 for k in keys if by["bare"][k]["passed"] and not by["stock"][k]["passed"])
        cheaper = sum(1 for k in keys if (by["bare"][k]["cost_usd"] or 0) < (by["stock"][k]["cost_usd"] or 0))
        summ["paired"] = dict(n=len(keys), stock_only=b, bare_only=c, mcnemar_p=mcnemar_exact(b, c),
                              bare_cheaper=cheaper,
                              sign_p=mcnemar_exact(cheaper, len(keys) - cheaper))
    Path(a.summary).write_text(json.dumps(summ, indent=1))
    print(json.dumps(summ, indent=1))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("run")
    s.add_argument("--tasks", default=str(HERE / "tasks.json"))
    s.add_argument("--reps", type=int, default=3)
    s.add_argument("--concurrency", type=int, default=3)
    s.add_argument("--timeout", type=int, default=1500)
    s.add_argument("--out", default=str(HERE / "results" / "runs.jsonl"))
    s = sub.add_parser("summary")
    s.add_argument("--out", default=str(HERE / "results" / "runs.jsonl"))
    s.add_argument("--summary", default=str(HERE / "results" / "summary.json"))
    a = ap.parse_args()
    {"run": cmd_run, "summary": cmd_summary}[a.cmd](a)


if __name__ == "__main__":
    main()
