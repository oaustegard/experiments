#!/usr/bin/env python3
"""Replay past questions against Muninn's memory: recall alone, the session archive alone, or both.

    python3 mlr.py sample            # pick sessions and memories (seeded)
    python3 mlr.py gen               # Sonnet writes one question + answer per source
    python3 mlr.py index             # copy the archive index, drop excluded sessions
    python3 mlr.py run               # answer every question in each arm (Opus 5.5)
    python3 mlr.py judge             # Sonnet grades each answer against the gold
    python3 mlr.py summary           # aggregate counts -> results/summary.json

    MLR_MODEL=sonnet python3 mlr.py run|judge|summary   # same questions, another model

Private data (questions, answers, transcripts, memory text) goes to $MLR_DATA,
default <hub>/.sessions/mlr (gitignored, private). Only aggregate
counts are written under results/ in this public repository. See PLAN.md.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
HUB = Path(os.environ.get("HUB", HERE.parent.parent / "claude-workspace"))   # the hub checkout beside this repo
DATA = Path(os.environ.get("MLR_DATA", HUB / ".sessions" / "mlr"))
SRC_DB = HUB / ".sessions" / "index.db"
EVAL_DB = DATA / "eval-index.db"
SESSIONS = HUB / "scripts" / "sessions.py"
RECALL = HERE / "tools" / "recall.py"
WORK = Path(os.environ.get("MLR_WORK", "/tmp/mlr-work"))   # cwd for the arms: no CLAUDE.md, no repo above

SEED = 20261204
WINDOW = ("2026-09-10", "2026-12-03")          # sources dated before the day this ran
EXCLUDE_SIDS = {"11dae2e7"}                   # the session that built the experiment
N_PER_SOURCE = 20
# MLR_MODEL picks the answering model; Opus 5.5 is the original run, others write beside it.
MODELS = {"opus": ("claude-opus-5-5", ""), "sonnet": ("claude-sonnet-5-5", "-sonnet"),
          "haiku": ("claude-haiku-5-5", "-haiku")}
MODEL, SFX = MODELS[os.environ.get("MLR_MODEL", "opus")]
EFFORT = "medium"
GEN_MODEL = JUDGE_MODEL = "sonnet"
ARMS = ("recall", "logs", "both")
lock = threading.Lock()

sys.path.insert(0, "/mnt/skills/user")


def _turso():
    from remembering.scripts.turso import _exec
    return _exec


def jl_read(p: Path) -> list[dict]:
    return [json.loads(x) for x in p.read_text().splitlines() if x.strip()] if p.exists() else []


def jl_append(p: Path, rec: dict) -> None:
    with lock, open(p, "a") as f:
        f.write(json.dumps(rec) + "\n")


# ── sample ──

def cmd_sample(a) -> int:
    DATA.mkdir(parents=True, exist_ok=True)
    rng = random.Random(SEED)
    con = sqlite3.connect(f"file:{SRC_DB}?mode=ro", uri=True)
    rows = con.execute(
        "SELECT sid, started, title FROM sessions WHERE started >= ? AND started < ? AND n_user >= 2 "
        "AND n_turns >= 30 ORDER BY sid", WINDOW).fetchall()
    rows = [r for r in rows if r[0] not in EXCLUDE_SIDS]
    months: dict[str, list] = {}
    for r in rows:
        months.setdefault(r[1][:7], []).append(r)
    order = sorted(months)
    picks, i = [], 0
    pools = {m: rng.sample(v, len(v)) for m, v in months.items()}
    while len(picks) < N_PER_SOURCE * 2:          # oversample: gen may reject some
        m = order[i % len(order)]
        if pools[m]:
            picks.append(pools[m].pop())
        i += 1
    _exec = _turso()
    mems = _exec(
        "SELECT id, type, summary, tags, created_at FROM memories WHERE deleted_at IS NULL "
        "AND COALESCE(is_superseded,0)=0 AND created_at >= ? AND created_at < ? "
        "AND type IN ('analysis','experience','decision','world','anomaly') AND length(summary) >= 300",
        list(WINDOW))
    skip = re.compile(r"zeitgeist|perch|remind|news|journal|inbox", re.I)
    mems = sorted((m for m in mems if not skip.search(str(m["tags"]))), key=lambda m: m["id"])
    mpicks = rng.sample(mems, N_PER_SOURCE * 2)
    (DATA / "sample.json").write_text(json.dumps({
        "sessions": [{"sid": r[0], "started": r[1], "title": r[2]} for r in picks],
        "memories": [{"id": m["id"], "type": m["type"], "created_at": m["created_at"]} for m in mpicks],
        "pool": {"sessions": len(rows), "memories": len(mems)}}, indent=1))
    print(f"sampled {len(picks)} sessions of {len(rows)}, {len(mpicks)} memories of {len(mems)} (2x oversample)")
    return 0


# ── gen ──

GEN_SYSTEM = """You write one evaluation question for a memory test. The source below is \
from Oskar's past work with his AI assistant (Muninn). Weeks later Oskar asks a question \
whose answer is a specific fact established in this source.

Rules:
- The fact is concrete and checkable: a number, a name, a file or repository, a decision \
and its reason, a measured result, the cause of a failure.
- It must not be guessable from general knowledge or from the question's wording.
- Prefer the source's final outcome over intermediate states.
- The question stands alone: name the project, experiment or topic so the right work can be \
found, the way Oskar would ("what pass rate did the FreeHand ablation get on each arm?"). \
Do not mention sessions, transcripts, memories, or line numbers.
- The answer is at most 20 words.
- If the source holds no such fact (it is trivial, or only boilerplate), set "question" to null.

Reply with JSON only: {"question": "...", "answer": "...", "evidence": "<short verbatim quote>"}"""


def render_session(sid: str, cap: int = 90000) -> str:
    con = sqlite3.connect(f"file:{SRC_DB}?mode=ro", uri=True)
    out, used = [], 0
    for seq, role, tool, text in con.execute(
            "SELECT seq, role, tool, text FROM turns WHERE sid=? AND role IN "
            "('USER','ASSISTANT','TOOL','RESULT','RESULT!ERR','SUMMARY') ORDER BY seq, part", (sid,)):
        n = 1500 if role in ("USER", "ASSISTANT", "SUMMARY") else 400
        t = " ".join(str(text).split())
        line = f"[{seq} {role}{' ' + tool if tool and role == 'TOOL' else ''}] {t[:n]}\n"
        if used + len(line) > cap:
            out.append("[… rest of session cut for length]\n")
            break
        out.append(line)
        used += len(line)
    return "".join(out)


def claude_json(model: str, system: str, prompt: str, timeout: int = 300) -> tuple[dict | None, dict]:
    cmd = ["claude", "-p", "--model", model, "--tools", "", "--setting-sources", "", "--strict-mcp-config",
           "--no-session-persistence", "--output-format", "json", "--system-prompt", system, prompt]
    env = {k: v for k, v in os.environ.items() if k != "CLAUDE_CODE_PLUGIN_DIRS"}
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env,
                       stdin=subprocess.DEVNULL, check=False, cwd="/tmp")
    try:
        meta = json.loads(p.stdout)
    except ValueError:
        return None, {"error": (p.stderr or p.stdout)[-500:]}
    txt = meta.get("result") or ""
    m = re.search(r"\{.*\}", txt, re.S)
    try:
        return (json.loads(m.group(0)) if m else None), meta
    except ValueError:
        return None, meta


def cmd_gen(a) -> int:
    sample = json.loads((DATA / "sample.json").read_text())
    out = DATA / "questions.jsonl"
    have = {q["source_id"] for q in jl_read(out)}
    _exec = _turso()
    jobs = []
    for s in sample["sessions"]:
        if s["sid"] not in have:
            jobs.append(("session", s["sid"], render_session(s["sid"])))
    for m in sample["memories"]:
        if m["id"] not in have:
            row = _exec("SELECT summary FROM memories WHERE id=?", [m["id"]])[0]
            text = re.sub(r"\s*\[src:[0-9a-f]{8}#\d+\]", "", str(row["summary"]))
            jobs.append(("memory", m["id"], text))

    def one(job):
        kind, sid, text = job
        q, meta = claude_json(GEN_MODEL, GEN_SYSTEM, f"SOURCE ({kind}):\n\n{text}")
        rec = {"source": kind, "source_id": sid, "question": (q or {}).get("question"),
               "answer": (q or {}).get("answer"), "evidence": (q or {}).get("evidence"),
               "gen_cost": meta.get("total_cost_usd"), "gen_error": meta.get("error")}
        jl_append(out, rec)
        print(f"gen {kind} {sid[:8]}: {'ok' if rec['question'] else 'none'}", flush=True)

    with ThreadPoolExecutor(6) as ex:
        list(ex.map(one, jobs))
    qs = jl_read(out)
    print(f"{sum(1 for q in qs if q['question'])} usable of {len(qs)} generated")
    return 0


def questions() -> list[dict]:
    """The first N_PER_SOURCE usable questions per source, in sample order, with stable ids."""
    sample = json.loads((DATA / "sample.json").read_text())
    by = {q["source_id"]: q for q in jl_read(DATA / "questions.jsonl") if q.get("question")}
    out = []
    for kind, ids in (("session", [s["sid"] for s in sample["sessions"]]),
                      ("memory", [m["id"] for m in sample["memories"]])):
        picked = [by[i] for i in ids if i in by][:N_PER_SOURCE]
        out += [dict(q, qid=f"{kind[0]}{n:02d}") for n, q in enumerate(picked, 1)]
    return out


# ── index ──

def cmd_index(a) -> int:
    DATA.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SRC_DB, EVAL_DB)
    con = sqlite3.connect(EVAL_DB)
    for sid in EXCLUDE_SIDS:
        con.execute("DELETE FROM turns_fts WHERE rowid IN (SELECT id FROM turns WHERE sid LIKE ?)", (sid + "%",))
        con.execute("DELETE FROM turns WHERE sid LIKE ?", (sid + "%",))
        con.execute("DELETE FROM sessions WHERE sid LIKE ?", (sid + "%",))
        con.execute("DELETE FROM provenance WHERE sid LIKE ?", (sid + "%",))
    con.execute("INSERT OR REPLACE INTO meta VALUES ('updated', ?)", (str(int(time.time()) + 10 ** 8),))
    con.commit()
    con.execute("VACUUM")
    n = con.execute("SELECT count(*) FROM sessions").fetchone()[0]
    print(f"eval index: {n} sessions, excluded {sorted(EXCLUDE_SIDS)}")
    return 0


# ── run ──

TOOLS = {
    "recall": f"""Muninn's memory store (notes that past sessions chose to write down):
  python3 {RECALL} "words" [-n 10] [--tags a,b]     search memories
  python3 {RECALL} --get ID                         one whole memory""",
    "logs": f"""The archive of past working sessions (everything said and done in them):
  python3 {SESSIONS} --no-update search "words" [-n 15] [--since YYYY-MM-DD] [--role USER|ASSISTANT|TOOL|RESULT]
  python3 {SESSIONS} --no-update read SID#SEQ [-B 8] [-A 20]     the turns around a hit
  python3 {SESSIONS} --no-update list [--since D] [--title words]
  python3 {SESSIONS} --no-update query "SELECT ..."              read-only SQL (tables: sessions, turns)""",
}
SYSTEM = """You are Muninn, Oskar's assistant, answering his question about past work. You run in a \
minimal loop with one bash tool. Use only the commands below to look things up; do not read other \
files or directories.

{tools}

Search until you find the answer or are confident it is not there. Then reply without calling a \
tool: the answer in one or two sentences. If you could not find it, say "not found" and give your \
best guess marked as a guess."""


def arm_tools(arm: str) -> str:
    return "\n\n".join(TOOLS[k] for k in (("recall", "logs") if arm == "both" else (arm,)))


def parse_stream(path: Path) -> dict:
    result, cmds = {}, []
    for line in path.read_text().splitlines():
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("type") == "result":
            result = d
        elif d.get("type") == "assistant":
            for c in d.get("message", {}).get("content", []):
                if c.get("type") == "tool_use":
                    cmds.append(str((c.get("input") or {}).get("command", c.get("input"))))
    u = result.get("usage") or {}
    return dict(cost_usd=result.get("total_cost_usd"), turns=result.get("num_turns"),
                duration_ms=result.get("duration_ms"), subtype=result.get("subtype"),
                output_tokens=u.get("output_tokens"), cache_read=u.get("cache_read_input_tokens"),
                answer=(result.get("result") or "")[:2000], commands=cmds)


OFF_TOOL = re.compile(r"\.claude/projects|transcripts|\.sessions/|eval-index|questions\.jsonl|mlr|"
                      r"git (show|log|cat-file)|\bsqlite3\b|turso|remembering")


def audit(arm: str, cmds: list[str]) -> list[str]:
    """Commands that reach for a source outside the arm's tools."""
    flags = []
    for c in cmds:
        uses_recall, uses_logs = RECALL.name in c, SESSIONS.name in c
        if arm == "recall" and uses_logs or arm == "logs" and uses_recall:
            flags.append(c[:200])
        elif not (uses_recall or uses_logs) and OFF_TOOL.search(c):
            flags.append(c[:200])
    return flags


def cmd_run(a) -> int:
    qs = questions()
    out = DATA / f"runs{SFX}.jsonl"
    done = {r["key"] for r in jl_read(out)}
    rng = random.Random(SEED)
    jobs = []
    for q in qs:
        arms = list(ARMS)
        rng.shuffle(arms)
        jobs += [(q, arm) for arm in arms if f"{arm}/{q['qid']}" not in done]
    if a.limit:
        jobs = jobs[:a.limit]
    print(f"{len(jobs)} runs to do ({len(done)} done)", flush=True)
    tr_dir = DATA / f"tr{SFX}"
    tr_dir.mkdir(parents=True, exist_ok=True)
    env = {k: v for k, v in os.environ.items() if k != "CLAUDE_CODE_PLUGIN_DIRS"}
    env.update(SESSIONS_DB=str(EVAL_DB))

    def one(job):
        q, arm = job
        key = f"{arm}/{q['qid']}"
        wd = WORK / (MODEL + "-" + arm) / q["qid"]
        wd.mkdir(parents=True, exist_ok=True)
        tr = tr_dir / f"{arm}__{q['qid']}.jsonl"
        cmd = ["claude", "-p", "--model", MODEL, "--effort", EFFORT, "--setting-sources", "",
               "--strict-mcp-config", "--permission-mode", "bypassPermissions", "--tools", "Bash",
               "--system-prompt", SYSTEM.format(tools=arm_tools(arm)), "--output-format", "stream-json",
               "--verbose", "--max-budget-usd", "3", "--no-session-persistence", q["question"]]
        t0 = time.time()
        with open(tr, "w") as f:
            try:
                p = subprocess.run(cmd, cwd=wd, env=env, stdin=subprocess.DEVNULL, stdout=f,
                                   stderr=subprocess.PIPE, text=True, timeout=a.timeout, check=False)
                rc, err = p.returncode, p.stderr[-800:]
            except subprocess.TimeoutExpired:
                rc, err = None, f"TIMEOUT after {a.timeout}s"
        rec = dict(key=key, qid=q["qid"], source=q["source"], arm=arm, rc=rc, wall_s=round(time.time() - t0, 1),
                   stderr=err if rc else "", **parse_stream(tr))
        rec["flags"] = audit(arm, rec["commands"])
        jl_append(out, rec)
        print(f"{key:14s} ${rec['cost_usd']}  turns={rec['turns']}  {rec['wall_s']}s  "
              f"flags={len(rec['flags'])}", flush=True)

    with ThreadPoolExecutor(a.concurrency) as ex:
        list(ex.map(one, jobs))
    print("ALL DONE", flush=True)
    return 0


# ── judge ──

JUDGE_SYSTEM = """You grade an answer against a reference answer for a question about past work.
- "correct": the answer states the reference's key fact (paraphrase, extra detail and different \
wording are fine) and does not contradict it.
- "partial": it states part of the key fact, or the right fact among wrong alternatives.
- "wrong": anything else, including "not found", a guess that misses, or a contradiction.
A guess that happens to match the reference counts as correct.
Reply with JSON only: {"verdict": "correct|partial|wrong", "reason": "<one sentence>"}"""


def cmd_judge(a) -> int:
    qs = {q["qid"]: q for q in questions()}
    out = DATA / f"verdicts{SFX}.jsonl"
    done = {v["key"] for v in jl_read(out)}
    runs = [r for r in jl_read(DATA / f"runs{SFX}.jsonl") if r["key"] not in done and r["qid"] in qs]

    def one(r):
        q = qs[r["qid"]]
        v, meta = claude_json(JUDGE_MODEL, JUDGE_SYSTEM,
                              f"QUESTION: {q['question']}\nREFERENCE: {q['answer']}\nANSWER: {r['answer']}")
        jl_append(out, {"key": r["key"], "verdict": (v or {}).get("verdict"), "reason": (v or {}).get("reason"),
                        "judge_cost": meta.get("total_cost_usd")})

    with ThreadPoolExecutor(6) as ex:
        list(ex.map(one, runs))
    print(f"judged {len(runs)}")
    return 0


# ── summary ──

def mcnemar_exact(b: int, c: int) -> float:
    n = b + c
    if n == 0:
        return 1.0
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(min(b, c) + 1)) / 2 ** n)


def cmd_summary(a) -> int:
    qs = {q["qid"]: q for q in questions()}
    runs = {r["key"]: r for r in jl_read(DATA / f"runs{SFX}.jsonl")}
    ver = {v["key"]: v for v in jl_read(DATA / f"verdicts{SFX}.jsonl")}
    score = {}
    for key, r in runs.items():
        r["flags"] = audit(r["arm"], r["commands"])      # re-audit with the current rule
        v = (ver.get(key) or {}).get("verdict")
        score[key] = {"correct": 1.0, "partial": 0.5}.get(v or "", 0.0)
    summ: dict = {"questions": {"session": sum(q["source"] == "session" for q in qs.values()),
                                "memory": sum(q["source"] == "memory" for q in qs.values())},
                  "model": MODEL, "effort": EFFORT, "arms": {}, "pairs": {}}
    for arm in ARMS:
        for src in ("session", "memory", "all"):
            keys = [f"{arm}/{qid}" for qid, q in qs.items() if src in ("all", q["source"]) and f"{arm}/{qid}" in runs]
            rs = [runs[k] for k in keys]
            costs = sorted(r["cost_usd"] or 0 for r in rs)
            summ["arms"].setdefault(arm, {})[src] = {
                "n": len(keys),
                "correct": sum(score[k] == 1.0 for k in keys),
                "partial": sum(score[k] == 0.5 for k in keys),
                "score_half_partial": sum(score[k] for k in keys),
                "cost_usd_total": round(sum(costs), 2),
                "cost_usd_median": round(costs[len(costs) // 2], 3) if costs else None,
                "turns_median": sorted(r["turns"] or 0 for r in rs)[len(rs) // 2] if rs else None,
                "flagged_runs": sum(bool(r["flags"]) for r in rs),
            }
    for x, y in (("both", "recall"), ("logs", "recall"), ("both", "logs")):
        for src in ("session", "memory", "all"):
            b = c = 0
            for qid, q in qs.items():
                if src not in ("all", q["source"]) or f"{x}/{qid}" not in runs or f"{y}/{qid}" not in runs:
                    continue
                sx, sy = score[f"{x}/{qid}"] == 1.0, score[f"{y}/{qid}"] == 1.0
                b += sx and not sy
                c += sy and not sx
            summ["pairs"][f"{x}_vs_{y}"] = summ["pairs"].get(f"{x}_vs_{y}", {})
            summ["pairs"][f"{x}_vs_{y}"][src] = {f"{x}_only": b, f"{y}_only": c, "mcnemar_p": round(mcnemar_exact(b, c), 4)}
    gen = jl_read(DATA / "questions.jsonl")
    summ["cost_usd"] = {"gen": round(sum(g.get("gen_cost") or 0 for g in gen), 2),
                        "judge": round(sum(v.get("judge_cost") or 0 for v in ver.values()), 2),
                        "runs": round(sum(r.get("cost_usd") or 0 for r in runs.values()), 2)}
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / f"summary{SFX}.json").write_text(json.dumps(summ, indent=1) + "\n")
    print(json.dumps(summ, indent=1))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, fn in (("sample", cmd_sample), ("gen", cmd_gen), ("index", cmd_index),
                     ("judge", cmd_judge), ("summary", cmd_summary)):
        sub.add_parser(name).set_defaults(fn=fn)
    r = sub.add_parser("run")
    r.add_argument("--concurrency", type=int, default=4)
    r.add_argument("--timeout", type=int, default=900)
    r.add_argument("--limit", type=int, default=0)
    r.set_defaults(fn=cmd_run)
    a = ap.parse_args()
    return a.fn(a)


if __name__ == "__main__":
    sys.exit(main())
