#!/usr/bin/env python3
"""Check every task directory under code-lanes/tasks against the format in TASKS.md.

  python3 code-lanes/validate.py [task_id ...]     exit 1 if any task fails
Checks: required files exist; reference passes visible and hidden; for kind=hidden_requirement the naive
solution passes visible and fails hidden; counts are in range; spec does not leak hidden test names.
"""
import json, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TASKS = HERE / "tasks"


def judge(task, sol, which):
    p = subprocess.run([sys.executable, str(HERE / "judge.py"), str(task), str(sol), which], capture_output=True, text=True)
    try:
        return json.loads(p.stdout.strip().splitlines()[-1])
    except Exception:
        return {"all_pass": False, "total": 0, "passed": 0, "error": "judge crashed: " + p.stderr[-200:]}


def check(task):
    errs = []
    meta_p = task / "meta.json"
    if not meta_p.exists():
        return ["no meta.json"]
    meta = json.loads(meta_p.read_text())
    ext = "swift" if meta.get("language") == "swift" else "py"
    need = ["spec.md", f"reference.{ext}", f"visible_tests.{ext}", f"hidden_tests.{ext}"]
    if meta.get("kind") == "hidden_requirement":
        need += [f"naive.{ext}"]
    for f in need:
        if not (task / f).exists():
            errs.append(f"missing {f}")
    if errs:
        return errs
    for which, lo, hi in (("visible", 6, 10), ("hidden", 15, 30)):
        r = judge(task, task / f"reference.{ext}", which)
        if not r["all_pass"]:
            errs.append(f"reference fails {which}: {r['passed']}/{r['total']} {r['error']}")
        elif not lo <= r["total"] <= hi:
            errs.append(f"{which} has {r['total']} tests, want {lo}-{hi}")
    if meta.get("kind") == "hidden_requirement":
        v, h = judge(task, task / f"naive.{ext}", "visible"), judge(task, task / f"naive.{ext}", "hidden")
        if not v["all_pass"]:
            errs.append(f"naive fails visible: {v['error']}")
        if h["all_pass"]:
            errs.append("naive passes hidden (the rule is not tested)")
        if not meta.get("hidden_rule"):
            errs.append("meta.hidden_rule missing")
    spec = (task / "spec.md").read_text().lower()
    if meta.get("kind") == "hidden_requirement" and meta.get("hidden_rule", "").lower() in spec and meta.get("hidden_rule"):
        errs.append("spec states the hidden rule verbatim")
    return errs


def main():
    ids = sys.argv[1:] or sorted(p.name for p in TASKS.iterdir() if p.is_dir())
    bad = 0
    for i in ids:
        e = check(TASKS / i)
        print(("ok   " if not e else "FAIL ") + i + ("" if not e else ": " + "; ".join(e)))
        bad += bool(e)
    print(f"{len(ids) - bad}/{len(ids)} tasks valid")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
