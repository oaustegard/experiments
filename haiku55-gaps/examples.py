"""Compare each example prompt as it stood in down-skilling 1.8.1 with its rules-first replacement.

    python3 examples.py run [--reps 4] [--jobs 24] [--max-usd 2] [--only a,b] [--arms old,new] [--model claude-haiku-5-5] [--efforts low,medium]
    python3 examples.py grade     # writes examples.json and prints the table
"""
import argparse
import collections
import concurrent.futures as cf
import json
import re
import subprocess
import sys
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import run as harness
from example_cases import EXAMPLES

from _lib.paths import spoke

LOG = HERE / "examples.jsonl"
OLD_COMMIT = "50e69d8"   # claude-skills, down-skilling 1.8.1


def old_prompt(name: str) -> str:
    kept = HERE / "prompts" / "old" / f"{name}.txt"
    if not kept.exists():
        md = subprocess.run(["git", "-C", str(spoke("claude-skills")), "show", f"{OLD_COMMIT}:down-skilling/examples/{name}.md"], capture_output=True, text=True, check=True).stdout
        kept.parent.mkdir(exist_ok=True)
        kept.write_text(re.search(r"```xml\n(.*?)\n```", md, re.DOTALL)[1] + "\n")
    return kept.read_text()


def request(name: str, arm: str, case: dict) -> dict:
    text = old_prompt(name) if arm == "old" else (HERE / "prompts" / f"{name}.txt").read_text()
    if name == "document-qa" and arm == "old":
        text = text.replace("{{retrieved_chunks}}", case["old_context"])
    for k, v in case["values"].items():
        text = text.replace("{{" + k + "}}", v)
    assert "{{" not in text, (name, arm, re.findall(r"{{.*?}}", text))
    if "input" in case:
        return {"user": text + "\n\n" + case["input"], "crm": True, "tool_set": case["tool_set"]}
    return {"user": text, "system": harness.calls.SYSTEM}


def logged() -> list:
    return [json.loads(x) for x in LOG.read_text().splitlines()] if LOG.exists() else []


def main_run(a) -> None:
    done = {(r["example"], r["case"], r["arm"], r["model"], r["effort"], r["rep"], r["prompt"]) for r in logged()}
    jobs = []
    for rep in range(a.reps):
        for name, f in EXAMPLES.items():
            if a.only and name not in a.only.split(","):
                continue
            for c in f():
                for arm in a.arms.split(","):
                    req = request(name, arm, c)
                    jobs += [(name, c["id"], arm, a.model, e, rep, req) for e in a.efforts.split(",")
                             if (name, c["id"], arm, a.model, e, rep, harness.digest(req)) not in done]
    lock, spent, bad = threading.Lock(), [0.0], []
    print(len(jobs), "calls to make", flush=True)

    def one(j):
        name, cid, arm, model, e, rep, req = j
        if spent[0] >= a.max_usd:
            return
        try:
            r = harness.ask(model, e, req)
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError, StopIteration) as x:
            bad.append(f"{name}/{cid}/{arm}: {type(x).__name__} {x}"[:200])
            return
        with lock:
            spent[0] += r["usd"] or 0
            if r["error"] or r["ran_as"] != [[model, e]]:
                bad.append(f"{name}/{cid}/{arm}: {r['ran_as']} {str(r['reply'])[:160]}")
                return
            with LOG.open("a") as f:
                f.write(json.dumps({"example": name, "case": cid, "arm": arm, "model": model, "effort": e, "rep": rep, "prompt": harness.digest(req),
                                    **{k: r[k] for k in ("reply", "usd", "out_tokens")}}, ensure_ascii=False) + "\n")
    with cf.ThreadPoolExecutor(a.jobs) as ex:
        list(ex.map(one, jobs))
    print(f"spent ${spent[0]:.3f}; {len(bad)} not kept")
    print("\n".join(bad[:15]))


def main_grade() -> None:
    cells = collections.defaultdict(list)
    for name, f in EXAMPLES.items():
        for c in f():
            now = {arm: harness.digest(request(name, arm, c)) for arm in ("old", "new")}
            for r in logged():
                if (r["example"], r["case"]) == (name, c["id"]) and r["prompt"] == now[r["arm"]]:
                    cells[name, r["arm"], r["model"], r["effort"], c["id"]].append((c["grade"](r["reply"]), r))
    out = {}
    for (name, arm, model, e, cid), rows in sorted(cells.items()):
        name = name + (" (held-out)" if cid.startswith("held-") else "")
        t = out.setdefault(name, {}).setdefault(f"{model.split('-')[1]}-{e}", {}).setdefault(arm, {"runs": 0, "runs_all_pass": 0, "checks_passed": 0, "checks": 0, "misses": {}, "usd": 0})
        for s, r in rows:
            v = {k: bool(x) for k, x in s.items() if k[0] != "_"}
            t["runs"] += 1
            t["runs_all_pass"] += all(v.values())
            t["checks_passed"] += sum(v.values())
            t["checks"] += len(v)
            t["usd"] = round(t["usd"] + (r["usd"] or 0), 5)
            for k, x in v.items():
                if not x:
                    t["misses"][f"{cid}:{k}"] = t["misses"].get(f"{cid}:{k}", 0) + 1
    (HERE / "examples.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    for name, ms in out.items():
        print(f"\n## {name}")
        for m, arms in ms.items():
            for arm, t in arms.items():
                print(f"  {m:14s} {arm}  runs {t['runs_all_pass']}/{t['runs']}  checks {t['checks_passed']}/{t['checks']}  ${t['usd'] / t['runs']:.4f}/run  {t['misses']}"[:520])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("cmd", choices=["run", "grade"])
    p.add_argument("--reps", type=int, default=4)
    p.add_argument("--jobs", type=int, default=24)
    p.add_argument("--max-usd", type=float, default=2)
    p.add_argument("--only", default="")
    p.add_argument("--arms", default="old,new")
    p.add_argument("--model", default="claude-haiku-5-5")
    p.add_argument("--efforts", default="low,medium")
    a = p.parse_args()
    main_run(a) if a.cmd == "run" else main_grade()
