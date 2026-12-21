"""Run the Lantern Maze benchmark (bench/lantern-monsters.json) against the deployed pi-lanes server
and tabulate it against the baseline.

  python3 bench_run.py start --label r1 [--attempts 2] [--only new-file-place,pure-logic]
  python3 bench_run.py collect --label r1 [--wait]     # rows, logs, the per-task table

It talks to the front door's MCP endpoint over HTTPS. The token comes from PI_LANES_TOKEN, or from
a proxy that adds it for the front-door host (as in a Claude Code on the Web session). `start`
writes results/bench_<label>.json with the job ids; `collect` adds each lane's full get_task row,
saves its event log under logs/ (gitignored) and writes per-lane stats read from that log.
"""
import argparse
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
URL = os.environ.get("PI_LANES_URL", "https://oaustegard--pi-lanes-front.us-east.modal.run")
REPO = "https://github.com/oaustegard/experiments"
BENCH = HERE / "bench" / "lantern-monsters.json"


def _headers():
    h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    tok = os.environ.get("PI_LANES_TOKEN", "")
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    return h


def call(name, args, timeout=120):
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}}
    req = urllib.request.Request(f"{URL}/mcp", json.dumps(body).encode(), _headers())
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                msg = json.loads(r.read())
            break
        except OSError:
            if attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))
    if "error" in msg:
        raise RuntimeError(f"{name}: {msg['error']}")
    return json.loads(msg["result"]["content"][0]["text"])


def fetch_log(job_id):
    req = urllib.request.Request(f"{URL}/log/{job_id}", headers=_headers())
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except OSError:
        return None


def log_stats(raw):
    """Per-reply facts from a lane's event log: output tokens and stop reason of each assistant
    reply, whether it called a tool, and the reply count that hit the cap."""
    replies = []
    for ln in raw.decode(errors="replace").splitlines():
        try:
            ev = json.loads(ln)
        except ValueError:
            continue
        if ev.get("type") != "message_end" or (ev.get("message") or {}).get("role") != "assistant":
            continue
        m = ev["message"]
        content = m.get("content") or []
        replies.append({"stop": m.get("stopReason"), "out": (m.get("usage") or {}).get("output", 0),
                        "tools": [c.get("name") for c in content if c.get("type") == "toolCall"],
                        "text_chars": sum(len(c.get("text", "")) for c in content if c.get("type") == "text"),
                        "thinking_chars": sum(len(c.get("thinking", "")) for c in content if c.get("type") == "thinking")})
    return {"replies": len(replies), "length_stops": sum(r["stop"] == "length" for r in replies),
            "max_reply_out": max((r["out"] for r in replies), default=0), "last": replies[-1] if replies else None}


def start(a):
    bench = json.loads(BENCH.read_text())
    only = set(a.only.split(",")) if a.only else None
    run = {"label": a.label, "started": time.time(), "attempts": a.attempts, "url": URL, "tasks": []}
    for t in bench["tasks"]:
        if only and t["name"] not in only:
            continue
        r = call("start_tasks", {"repo": REPO, "ref": t["ref"], "tasks": [t["task"]], "check": t["check"],
                                 "attempts": a.attempts, "timeout_s": t.get("timeout_s", 1500)})
        if "job_ids" not in r:
            sys.exit(f"{t['name']}: {r}")
        run["tasks"].append({"name": t["name"], "job_ids": r["job_ids"]})
        print(t["name"], r["job_ids"], flush=True)
    out = HERE / "results" / f"bench_{a.label}.json"
    out.write_text(json.dumps(run, indent=1))
    print("wrote", out)


def collect(a):
    path = HERE / "results" / f"bench_{a.label}.json"
    run = json.loads(path.read_text())
    bench = {t["name"]: t for t in json.loads(BENCH.read_text())["tasks"]}
    ids = [j for t in run["tasks"] for j in t["job_ids"]]
    while True:
        w = call("wait_all", {"job_ids": ids, "wait_s": 50 if a.wait else 0}, timeout=120)
        if not a.wait or not w["running"]:
            break
        print(f"{len(w['running'])} running, {round((time.time() - run['started']) / 60)} min", flush=True)
    logs = HERE / "logs"
    logs.mkdir(exist_ok=True)
    rows = {}
    for j in ids:
        r = call("get_task", {"job_id": j})
        raw = fetch_log(j) if r.get("status") in ("done", "error") else None
        if raw:
            (logs / f"{j}.jsonl").write_bytes(raw)
            r["log_stats"] = log_stats(raw)
        r.pop("final_message", None) if len(r.get("final_message", "")) > 1500 else None
        rows[j] = r
    run["rows"] = rows
    lines = ["| task | baseline | this run | turns | seconds | length stops |", "|---|---|---|---|---|---|"]
    passed = total = base_pass = base_total = 0
    for t in run["tasks"]:
        b = bench[t["name"]]["baseline"]
        bp = sum(x["result"].startswith("pass") for x in b)
        base_pass, base_total = base_pass + bp, base_total + len(b)
        rs = [rows[j] for j in t["job_ids"]]
        p = sum(r.get("result") == "pass" for r in rs)
        passed, total = passed + p, total + len(rs)
        lines.append(f"| {t['name']} | {bp}/{len(b)} | {p}/{len(rs)} | {', '.join(str(r.get('turns', '-')) for r in rs)} "
                     f"| {', '.join(str(round(r.get('seconds') or 0)) for r in rs)} "
                     f"| {', '.join(str((r.get('log_stats') or {}).get('length_stops', '-')) for r in rs)} |")
    lines.append(f"| **total** | {base_pass}/{base_total} | {passed}/{total} | | | |")
    run["table"] = "\n".join(lines)
    run["score"] = {"passed": passed, "lanes": total, "baseline_passed": base_pass, "baseline_lanes": base_total}
    path.write_text(json.dumps(run, indent=1))
    print(run["table"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("start")
    s.add_argument("--label", required=True)
    s.add_argument("--attempts", type=int, default=2)
    s.add_argument("--only", default="")
    c = sub.add_parser("collect")
    c.add_argument("--label", required=True)
    c.add_argument("--wait", action="store_true")
    a = ap.parse_args()
    start(a) if a.cmd == "start" else collect(a)
