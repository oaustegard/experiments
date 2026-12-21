"""Run and grade the gap probes on Claude Haiku 5.5.

    python3 run.py run [--reps 4] [--jobs 12] [--max-usd 3] [--only gap,gap] [--efforts low,medium]
    python3 run.py grade            # writes results.json and prints the table
"""
import argparse
import collections
import concurrent.futures as cf
import hashlib
import json
import subprocess
import tempfile
import threading
import uuid
from pathlib import Path

import calls
import probes_a
import probes_b

HERE = Path(__file__).resolve().parent
LOG = HERE / "runs.jsonl"
MODEL = "claude-haiku-5-5"
GAPS = {**probes_a.GAPS, **probes_b.GAPS}


def ask(model: str, effort: str, req) -> dict:
    if isinstance(req, str):
        return calls.call(model, effort, req)
    if "turns" in req:
        return calls.converse(model, effort, req["turns"], req["system"])
    if not req.get("crm"):
        return calls.call(model, effort, req["user"], req["system"])
    log = Path(tempfile.gettempdir()) / f"crm-{uuid.uuid4()}.jsonl"
    server = {"command": "python3", "args": [str(HERE / "crm_server.py")], "env": {"CRM_LOG": str(log), "CRM_SET": req.get("tool_set", "")}}
    out = calls.call(model, effort, req["user"], tools={"config": {"mcpServers": {"crm": server}}, "allowed": "mcp__crm"})
    out["reply"] = {"text": out["reply"], "calls": [json.loads(x) for x in log.read_text().splitlines()] if log.exists() else []}
    log.unlink(missing_ok=True)
    return out


def digest(req) -> str:
    return hashlib.sha256(json.dumps(req, sort_keys=True).encode()).hexdigest()[:10]


def logged() -> list:
    return [json.loads(x) for x in LOG.read_text().splitlines()] if LOG.exists() else []


def run(a) -> None:
    done = {(r["gap"], r["case"], r["arm"], r["effort"], r["rep"], r["prompt"]) for r in logged()}
    jobs = [(g, c, arm, e, rep) for rep in range(a.reps) for g, f in GAPS.items() if not a.only or g in a.only.split(",")
            for c in f() for arm in c["arms"] for e in a.efforts.split(",")]
    jobs = [j for j in jobs if (j[0], j[1]["id"], j[2], j[3], j[4], digest(j[1]["arms"][j[2]])) not in done]
    lock, spent, bad = threading.Lock(), [0.0], []
    print(len(jobs), "calls to make", flush=True)

    def one(j):
        g, c, arm, e, rep = j
        if spent[0] >= a.max_usd:
            return
        try:
            r = ask(MODEL, e, c["arms"][arm])
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError, StopIteration) as x:
            bad.append(f"{g}/{c['id']}/{arm}: {type(x).__name__} {x}"[:200])
            return
        with lock:
            spent[0] += r["usd"] or 0
            refused = r["error"] and "can't help with this" in str(r["reply"])
            if refused:
                r["reply"] = {"refused": r["reply"]}
            elif r["error"] or r["ran_as"] != [[MODEL, e]]:
                bad.append(f"{g}/{c['id']}/{arm}: {r['ran_as']} {str(r['reply'])[:120]}")
                return
            with LOG.open("a") as f:
                f.write(json.dumps({"gap": g, "case": c["id"], "arm": arm, "effort": e, "rep": rep, "prompt": digest(c["arms"][arm]),
                                    **{k: r[k] for k in ("reply", "usd", "out_tokens")}}, ensure_ascii=False) + "\n")
    with cf.ThreadPoolExecutor(a.jobs) as ex:
        list(ex.map(one, jobs))
    print(f"spent ${spent[0]:.3f}; {len(bad)} not kept")
    print("\n".join(bad[:15]))


def grade() -> None:
    cases = {(g, c["id"]): c for g, f in GAPS.items() for c in f()}
    cells = collections.defaultdict(list)
    for r in logged():
        c = cases.get((r["gap"], r["case"]))
        if c and r["arm"] in c["arms"] and r["prompt"] == digest(c["arms"][r["arm"]]):
            refused = isinstance(r["reply"], dict) and "refused" in r["reply"]
            cells[r["gap"], r["case"], r["arm"], r["effort"]].append(({"not_refused": False} if refused else c["grade"](r["reply"]), r))
    out = {}
    for (g, case, arm, e), rows in sorted(cells.items()):
        checks = collections.defaultdict(list)
        for s, _ in rows:
            for k, v in s.items():
                checks[k].append(v)
        scored = [[v for k, v in s.items() if k[0] != "_"] for s, _ in rows]
        cell = {"runs": len(rows), "all_pass": sum(all(x) for x in scored), "checks_passed": sum(map(sum, scored)), "checks": sum(map(len, scored)),
                "misses": {k: f"{len(v) - sum(v)}/{len(v)}" for k, v in checks.items() if k[0] != "_" and not all(v)},
                "usd_per_run": round(sum(r["usd"] or 0 for _, r in rows) / len(rows), 5)}
        for k, v in checks.items():
            if k[0] == "_":
                cell[k[1:]] = dict(collections.Counter(map(str, v)).most_common(8))
        out.setdefault(g, {}).setdefault(case, {}).setdefault(arm, {})[e] = cell
    (HERE / "results.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    for g, cs in out.items():
        print(f"\n## {g}")
        for case, arms in cs.items():
            for arm, es in arms.items():
                for e, c in es.items():
                    extra = {k: v for k, v in c.items() if k in ("reading", "words", "count", "claimed_right", "bad")}
                    print(f"  {case:18s} {arm:14s} {e:6s} {c['all_pass']}/{c['runs']}  checks {c['checks_passed']}/{c['checks']}  {c['misses'] or ''} {extra or ''}"[:330])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("cmd", choices=["run", "grade"])
    p.add_argument("--reps", type=int, default=4)
    p.add_argument("--jobs", type=int, default=12)
    p.add_argument("--max-usd", type=float, default=3)
    p.add_argument("--only", default="")
    p.add_argument("--efforts", default="low,medium")
    a = p.parse_args()
    run(a) if a.cmd == "run" else grade()
