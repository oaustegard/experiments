#!/usr/bin/env python3
"""Arms and token accounting for inkling-fact-forwarding. Resumable: one JSONL row per (task, arm).

    python3 harness.py --calibrate                                   # token counts of one task's prompts
    python3 harness.py --split dev --ids 0-9 --out results/dev_pilot.jsonl
    python3 harness.py --split heldout --out results/heldout.jsonl   # the registered run (all arms)

Needs the patched erisinky binary (INKLING_BATCH_BIN, see tooling/README.md), outside the Claude Code sandbox.
Every arm uses the same sampler (T 0.7, top-p 0.95, top-k 64) and thinking off; the model may reason briefly in its
visible answer. Seeds are derived per (task, arm, call), but a sampled lane's output also depends on the lane layout.

Arms (see PLAN.md): solo, vote (16 samples of the solo prompt from one shared prefill; vote@n and pass@n for any n <= 16
are taken from them in score.py), fwd (4 readers extract facts, 4 answers from the pooled facts, majority), fwd-hub (the
same facts, one answer), ctx-fwd (readers also add a comment that is forwarded), fwd8 (8 readers, 8 answers).
Deviation from PLAN.md: fwd has two rounds (extract, answer), not three; the plan's R2 and R3 are merged because every
lane in R2 would receive the pooled facts and answer anyway.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "tooling"))
import inkling_batch_mcp as eng  # noqa: E402

TASK_FILES = {"dev": os.path.join(HERE, "tasks", "dev.jsonl"), "heldout": os.path.join(HERE, "tasks", "heldout.jsonl")}
ARMS = ["solo", "vote", "fwd", "fwd-hub", "ctx-fwd", "fwd8"]
VOTE_SAMPLES = 16
TEMP, TOP_P, TOP_K = 0.7, 0.95, 64
ANSWER_TOKENS, EXTRACT_TOKENS = 1200, 1200

SYSTEM = "You are a careful analyst. Answer only from the text you are given."


# --------------------------------------------------------------------------- prompts (frozen before the held-out run)

def table(task: dict) -> str:
    if (task.get("level") or 0) >= 3:                         # distributed profiles: requirements in the question, facts in the document
        names = ", ".join(c["name"] for c in task["candidates"])
        return f"Candidates: {names}.\nRequirement: the chosen candidate must {task['requirement_text']}."
    attrs = task.get("attrs") or ["region", "power", "size", "grade"]
    rows = [f"- {c['name']}: " + "; ".join(f"{a}={c[a]}" for a in attrs) for c in task["candidates"]]
    return f"Candidates (attributes: {', '.join(attrs)}):\n" + "\n".join(rows)


def final(task: dict) -> str:
    if (task.get("level") or 0) >= 3:
        return ("Task: choose the one candidate that meets ALL of the requirement, using the facts. Reply in exactly this "
                "format. First a line 'PROFILES:' followed by one line per candidate, 'Name: attribute=value, ...', for "
                "every attribute in the requirement, taking the facts as given and applying corrections (write ? for a "
                "value no fact states). Then a line 'MEETS ALL:' naming the candidates whose values match the requirement "
                "on every attribute. Then a final line: ANSWER: <candidate name>")
    return ("Task: choose the one candidate that meets ALL the requirements stated in the document. Think in at most six "
            "short lines, then end with a final line: ANSWER: <candidate name>")


def solo_prompt(task: dict) -> str:
    n = len(task["shards"])
    body = "\n\n".join(f"=== PART {i + 1} OF {n} ===\n{s}" for i, s in enumerate(task["shards"]))
    if (task.get("level") or 0) >= 3:
        intro = (f"The document below has {n} parts. It states facts about the candidates; each fact is stated once, in some "
                 f"part. A note that says a clerical error was corrected means the earlier wrong value is false. Notes that "
                 f"favour a candidate are opinions, not facts.")
    else:
        intro = (f"The document below has {n} parts. It states requirements that the chosen candidate must meet. Each "
                 f"requirement is stated once, in some part. Notes in the document that favour a candidate are opinions, not requirements.")
    return f"{table(task)}\n\n{intro}\n\n{body}\n\n{final(task)}"


def extract_prompt(task: dict, shard: str, i: int, n: int, comment: bool) -> str:
    extra = (" After the quotes, add one line starting with COMMENT: that names the candidate you currently favour and why."
             if comment else "")
    if (task.get("level") or 0) >= 3:
        what = ("Quote verbatim every sentence in your part that states a fact about one of the candidates, including notes "
                "that correct a clerical error. Ignore opinions and recommendations. If there is nothing, write NONE.")
    else:
        what = ("Quote verbatim every sentence in your part that states a requirement or condition the chosen candidate must "
                "meet. Also quote any sentence that gives a fact about one of the candidates. Ignore opinions and "
                "recommendations. If there is nothing, write NONE.")
    return (f"{table(task)}\n\nYou are reader {i} of {n}. You can see only PART {i} OF {n} of a document; the other readers see "
            f"the other parts. Another reader will pick the candidate from everything the readers report, so do NOT pick a "
            f"candidate.\n\n{what}{extra}\n\n=== PART {i} OF {n} ===\n{shard}\n=== END OF PART {i} ===")


def pooled_prompt(task: dict, reports: list[str], comment: bool) -> str:
    n = len(reports)
    what = "facts and comments" if comment else "facts"
    body = "\n\n".join(f"[Reader {i + 1}]\n{r}" for i, r in enumerate(reports))
    return (f"{table(task)}\n\n{n} readers each read one part of a document and reported the {what} they found. Their "
            f"reports follow. No single reader saw the whole document. A note that says a clerical error was corrected "
            f"means the earlier wrong value is false.\n\n{body}\n\n{final(task)}")


def prompts_sha() -> str:
    t = {"id": 0, "attrs": ["region"], "candidates": [{"name": "A", "region": "r"}], "shards": ["x", "y"], "requirement_text": "q"}
    t3 = dict(t, level=3)
    blob = "|".join([SYSTEM, solo_prompt(t), extract_prompt(t, "x", 1, 2, False), extract_prompt(t, "x", 1, 2, True),
                     pooled_prompt(t, ["a", "b"], False), pooled_prompt(t, ["a", "b"], True),
                     solo_prompt(t3), extract_prompt(t3, "x", 1, 2, False), extract_prompt(t3, "x", 1, 2, True), pooled_prompt(t3, ["a", "b"], False),
                     str((TEMP, TOP_P, TOP_K, ANSWER_TOKENS, EXTRACT_TOKENS, VOTE_SAMPLES))])
    return hashlib.sha256(blob.encode()).hexdigest()


# --------------------------------------------------------------------------- engine calls with accounting

def seed_for(*parts) -> int:
    return int(hashlib.sha256("-".join(map(str, parts)).encode()).hexdigest()[:8], 16) | 1


def sp(max_tokens: int, seed: int, temp: float = TEMP, deadline: float = 900.0) -> dict:
    return {"max_tokens": max_tokens, "thinking": "off", "temperature": temp, "top_p": TOP_P, "top_k": TOP_K, "seed": seed,
            "deadline_s": deadline, "include_reasoning": False, "max_output_chars": 100000}


def wait_quiet(max_s: float = 600.0) -> dict:
    """Wait for other GPU-heavy processes (another session's llama-bench) to finish; report how long and what remained."""
    t0, busy = time.time(), eng._busy_processes()
    while busy and time.time() - t0 < max_s:
        time.sleep(5)
        busy = eng._busy_processes()
    return {"waited_s": round(time.time() - t0, 1), "still_busy": busy}


def battery() -> tuple[int | None, bool | None]:
    """(percent, discharging) from pmset, or (None, None)."""
    try:
        out = subprocess.run(["pmset", "-g", "batt"], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return None, None
    m = re.search(r"(\d+)%;\s*([a-z ]+);", out)
    return (int(m.group(1)), m.group(2).strip() == "discharging") if m else (None, None)


def battery_guard(low: int = 12, resume: int = 25, max_wait_s: float = 3600.0) -> float:
    """Pause while the battery is low and draining (the adapter may not keep up with a long GPU run)."""
    t0 = time.time()
    pct, draining = battery()
    while pct is not None and draining and pct < low and time.time() - t0 < max_wait_s:
        print(f"        battery {pct}% and discharging: pausing; will resume above {resume}% or when charging", flush=True)
        while time.time() - t0 < max_wait_s:
            time.sleep(60)
            pct, draining = battery()
            if pct is None or not draining or pct >= resume:
                break
    return round(time.time() - t0, 1)


def call(name: str, prompts: list[str], params: dict, *, shared_n: int | None = None, lanes: int | None = None) -> dict:
    battery_guard()
    q = wait_quiet()
    rows, summary, meta = eng.run_engine(prompts, params, system=SYSTEM, lanes=lanes or len(prompts), shared_n=shared_n)
    errs = [r for r in rows if "error" in r]
    if errs:
        raise RuntimeError(f"{name}: engine error rows {errs[:2]}")
    return {
        "name": name, "lanes": meta["lanes_used"], "wall_s": meta["wall_s"],
        "prompt_tokens_computed": summary["prompt_tokens"], "gen_tokens": summary["gen_tokens"],
        "prompt_tokens_raw": sum(r["prompt_tokens"] for r in rows), "prefill_ms": summary["prompt_ms"], "gen_ms": summary["gen_ms"],
        "waited_s": q["waited_s"], "contended": bool(q["still_busy"] or meta.get("warnings")),
        "rows": rows,
    }


def parse_choice(text: str, names: list[str]) -> str | None:
    a = eng._extract_answer(text, None)
    if not a:
        return None
    found = [n for n in names if re.search(rf"\b{re.escape(n)}\b", a, re.I)]
    return found[0] if len(found) == 1 else None


def majority(choices: list[str | None]) -> tuple[str | None, dict]:
    votes = Counter(c for c in choices if c)
    if not votes:
        return None, {}
    top = max(votes.values())
    winner = next(c for c in choices if c and votes[c] == top)          # ties go to the first lane
    return winner, dict(votes.most_common())


def tally(call_: dict, task: dict) -> dict:
    names = [c["name"] for c in task["candidates"]]
    choices = [parse_choice(r["content"], names) for r in call_["rows"]]
    winner, votes = majority(choices)
    unparsed_text = {i: r["content"][-1800:] for i, (c, r) in enumerate(zip(choices, call_["rows"])) if c is None}
    return {"unparsed_text": unparsed_text, "choices": choices, "pred": winner, "votes": votes, "correct": winner == task["answer"],
            "unparsed": sum(c is None for c in choices), "finishes": [r["finish"] for r in call_["rows"]],
            "gen_tokens_each": [r["gen_tokens"] for r in call_["rows"]]}


def _norm(x: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", x.lower())).strip()


def recall(text: str, task: dict) -> list[bool]:
    """One bool per entry of task['requirements']. Level 3: the candidate name and the value phrase must share a line."""
    if (task.get("level") or 0) >= 3:
        lines = [_norm(l) for l in text.split("\n")]
        return [any(_norm(r["name"]) in l and _norm(r["key"]) in l for l in lines) for r in task["requirements"]]
    norm = _norm(text)
    return [_norm(r["key"]) in norm for r in task["requirements"]]


def recall_decisive(rec: list[bool], task: dict) -> list[bool]:
    return [b for b, r in zip(rec, task["requirements"]) if r.get("decisive", True)]


def totals(calls: list[dict]) -> dict:
    return {"prompt_raw": sum(c["prompt_tokens_raw"] for c in calls), "prompt_computed": sum(c["prompt_tokens_computed"] for c in calls),
            "gen": sum(c["gen_tokens"] for c in calls), "wall_s": round(sum(c["wall_s"] for c in calls), 2),
            "calls": len(calls), "contended": any(c["contended"] for c in calls)}


def slim(c: dict) -> dict:
    return {k: v for k, v in c.items() if k != "rows"}


# --------------------------------------------------------------------------- arms

def arm_solo(task: dict, temp: float = TEMP) -> dict:
    c = call("solo", [solo_prompt(task)], sp(ANSWER_TOKENS, seed_for(task["id"], "solo"), temp), lanes=1)
    return {"result": tally(c, task), "calls": [slim(c)], "tokens": totals([c]), "outputs": [c["rows"][0]["content"][:1200]]}


def arm_vote(task: dict) -> dict:
    c = call("vote", [solo_prompt(task)], sp(ANSWER_TOKENS, seed_for(task["id"], "vote")), shared_n=VOTE_SAMPLES)
    t = tally(c, task)
    t["samples_per_lane_prompt_tokens"] = c["rows"][0]["prompt_tokens"]
    return {"result": t, "calls": [slim(c)], "tokens": totals([c]), "outputs": [r["content"][:600] for r in c["rows"][:3]]}


def extract_round(task: dict, shards: list[str], comment: bool, tag: str) -> tuple[dict, list[str]]:
    n = len(shards)
    prompts = [extract_prompt(task, s, i + 1, n, comment) for i, s in enumerate(shards)]
    c = call(f"{tag}-extract", prompts, sp(EXTRACT_TOKENS, seed_for(task["id"], tag, "r1")))
    return c, [r["content"].strip() or "NONE" for r in c["rows"]]


def answer_round(task: dict, reports: list[str], comment: bool, n_answers: int, tag: str) -> dict:
    prompt = pooled_prompt(task, reports, comment)
    params = sp(ANSWER_TOKENS, seed_for(task["id"], tag, "r2"))
    if n_answers == 1:
        return call(f"{tag}-answer", [prompt], params, lanes=1)
    return call(f"{tag}-answer", [prompt], params, shared_n=n_answers)


def fwd_like(task: dict, shards: list[str], comment: bool, n_answers: int, tag: str) -> dict:
    c1, reports = extract_round(task, shards, comment, tag)
    c2 = answer_round(task, reports, comment, n_answers, tag)
    facts = "\n\n".join(reports)
    t = tally(c2, task)
    t["extraction_recall"] = recall(facts, task)
    t["extraction_recall_decisive"] = recall_decisive(t["extraction_recall"], task)
    t["r1_finishes"] = [r["finish"] for r in c1["rows"]]
    t["r1_gen_tokens"] = [r["gen_tokens"] for r in c1["rows"]]
    return {"result": t, "calls": [slim(c1), slim(c2)], "tokens": totals([c1, c2]), "reports": reports,
            "outputs": [r["content"][:600] for r in c2["rows"][:2]]}


def arm_fwd(task: dict) -> dict:
    return fwd_like(task, task["shards"], False, 4, "fwd")


def arm_ctx_fwd(task: dict) -> dict:
    return fwd_like(task, task["shards"], True, 4, "ctx-fwd")


def arm_fwd8(task: dict) -> dict:
    return fwd_like(task, task["shards8"], False, 8, "fwd8")


def arm_fwd_hub(task: dict, fwd_row: dict) -> dict:
    """Same R1 reports as fwd (reused, so the two arms are paired); one hub lane answers."""
    reports = fwd_row["reports"]
    c2 = answer_round(task, reports, False, 1, "fwd-hub")
    t = tally(c2, task)
    t["extraction_recall"] = fwd_row["result"]["extraction_recall"]
    t["extraction_recall_decisive"] = fwd_row["result"]["extraction_recall_decisive"]
    # the R1 call is shared with fwd: charge fwd-hub for it so the budgets are honest, but do not rerun it
    c1 = fwd_row["calls"][0]
    return {"result": t, "calls": [c1, slim(c2)], "tokens": totals([c1, c2]), "reports": reports, "outputs": [c2["rows"][0]["content"][:600]],
            "r1_reused_from": "fwd"}


# --------------------------------------------------------------------------- driver

def load_tasks(split: str, ids: set[int] | None) -> list[dict]:
    with open(TASK_FILES[split], encoding="utf-8") as f:
        tasks = [json.loads(l) for l in f]
    return [t for t in tasks if ids is None or t["id"] in ids]


def parse_ids(s: str | None) -> set[int] | None:
    if not s:
        return None
    out: set[int] = set()
    for part in s.split(","):
        a, _, b = part.partition("-")
        out.update(range(int(a), int(b or a) + 1))
    return out


def file_sha(path: str) -> str:
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def run_meta(split: str, out: str) -> dict:
    return {"started": time.strftime("%Y-%m-%dT%H:%M:%S"), "split": split, "engine": eng._bin(), "engine_sha256": file_sha(eng._bin()),
            "model": eng._model(), "tasks_sha256": file_sha(TASK_FILES[split]), "gen_tasks_sha256": file_sha(os.path.join(HERE, "gen_tasks.py")),
            "prompts_sha256": prompts_sha(), "sampler": {"temp": TEMP, "top_p": TOP_P, "top_k": TOP_K, "thinking": "off"},
            "vote_samples": VOTE_SAMPLES, "power": eng._power_state(), "out": os.path.basename(out)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=list(TASK_FILES), default="dev")
    ap.add_argument("--ids", help="e.g. 0-9,12")
    ap.add_argument("--arms", default=",".join(ARMS))
    ap.add_argument("--out", default=os.path.join(HERE, "results", "dev_pilot.jsonl"))
    ap.add_argument("--calibrate", action="store_true")
    ap.add_argument("--greedy", action="store_true", help="pilot: run the solo arm greedily (temperature 0) as well")
    a = ap.parse_args()
    os.environ.setdefault("INKLING_BATCH_PROGRESS_FILE", os.path.join(HERE, "results", "progress.json"))
    os.environ.setdefault("INKLING_BATCH_CTX_CAP", "65536")
    eng._log = lambda msg: None              # the server logs a line per second; the harness prints its own progress
    arms = a.arms.split(",")
    tasks = load_tasks(a.split, parse_ids(a.ids))
    if a.calibrate:
        t = tasks[0]
        c = call("calibrate", [solo_prompt(t)], sp(4, 1), lanes=1)
        shard_chars = sum(len(s) for s in t["shards"])
        pt = c["rows"][0]["prompt_tokens"]
        print(f"task {t['id']}: solo prompt {pt} tokens for {shard_chars} shard chars = {shard_chars / pt:.2f} chars/token; "
              f"per 4-shard task about {pt} tokens; wall {c['wall_s']} s (prefill {c['prefill_ms']:.0f} ms)")
        return 0
    done: dict[tuple[int, str], dict] = {}
    if os.path.isfile(a.out):
        with open(a.out, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                if "task" in r:
                    done[(r["task"], r["arm"])] = r
    meta_path = a.out + ".meta.json"
    if not os.path.isfile(meta_path):
        with open(meta_path, "w") as f:
            json.dump(run_meta(a.split, a.out), f, indent=1)
    runners = {"solo": arm_solo, "vote": arm_vote, "fwd": arm_fwd, "ctx-fwd": arm_ctx_fwd, "fwd8": arm_fwd8}
    t_start = time.time()
    for n, task in enumerate(tasks):
        for arm in arms:
            key = (task["id"], arm)
            if key in done:
                continue
            t0 = time.time()
            if arm == "fwd-hub":
                fr = done.get((task["id"], "fwd"))
                if fr is None:
                    raise SystemExit("fwd-hub needs the fwd row of the same task; run fwd first")
                res = arm_fwd_hub(task, fr)
            else:
                res = runners[arm](task)
            row = {"task": task["id"], "split": task["split"], "arm": arm, "answer": task["answer"], "k": task["k"], **res,
                   "finished": time.strftime("%H:%M:%S")}
            done[key] = row
            with open(a.out, "a", encoding="utf-8") as f:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
            r = row["result"]
            print(f"[{n + 1}/{len(tasks)}] task {task['id']:3d} {arm:8s} {'ok ' if r['correct'] else 'BAD'} pred={r['pred']} "
                  f"votes={r.get('votes')} tokens={row['tokens']['prompt_raw']}+{row['tokens']['gen']} wall={row['tokens']['wall_s']}s"
                  + (" CONTENDED" if row["tokens"]["contended"] else ""), flush=True)
        if a.greedy and (task["id"], "solo-greedy") not in done:
            res = arm_solo(task, temp=0.0)
            row = {"task": task["id"], "split": task["split"], "arm": "solo-greedy", "answer": task["answer"], "k": task["k"], **res}
            done[(task["id"], "solo-greedy")] = row
            with open(a.out, "a", encoding="utf-8") as f:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
            print(f"        task {task['id']:3d} solo-greedy {'ok ' if res['result']['correct'] else 'BAD'} finishes={res['result']['finishes']} "
                  f"gen={res['tokens']['gen']}", flush=True)
    print(f"done in {time.time() - t_start:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
