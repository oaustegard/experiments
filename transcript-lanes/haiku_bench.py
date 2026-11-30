#!/usr/bin/env python3
"""transcript-lanes Haiku round: the same pipeline as bench.py (map every section with every task, keep verbatim quotes,
pre-screen each item YES/NO, rank, cap the summary, Sonnet judge, regex scoring), with Claude Haiku 5.5 in place of the
Inkling engine. Only run_engine is replaced: prompts, parsing, quote check, ranking and judge are bench.py's and the
tool's own code, so a difference in facts found is the model's.

  map     Haiku map + pre-screen for every session, per arm (writes OUT/<sid>/<arm>/summary.json, items.jsonl, meta.json)
  judge   Sonnet writes each deliverable from the task and the summary only (bench.EXEC_PROMPT)
  report  results/haiku_counts.json: facts found, recall at each stage, paired differences against the baselines and
          against the Inkling lanes-low arm in results/counts.json

Arms: haiku-6k (6,000-token sections, as the Inkling lanes) and haiku-60k (60,000-token sections, under Haiku's
100K-token price tier). Environment: TL_DATA, TL_OUT (default /tmp/transcript-lanes-haiku-out), HK_EFFORT (low).
"""
import argparse, concurrent.futures as cf, json, os, re, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ.setdefault("TL_OUT", "/tmp/transcript-lanes-haiku-out")
sys.path.insert(0, str(HERE))
import bench as B                    # noqa: E402

EFFORT = os.environ.get("HK_EFFORT", "low")
ARMS = {"haiku-6k": 6000, "haiku-60k": 60000}
WORKERS = int(os.environ.get("HK_WORKERS", "8"))
COST = {"usd": 0.0, "calls": 0, "failed": 0}


def haiku(prompt: str, system: str | None, timeout: int = 900) -> dict:
    """One headless Haiku call. A failed call returns content None (never ''), so it is counted, not read as empty."""
    B.EMPTY.mkdir(parents=True, exist_ok=True)
    cmd = ["claude", "-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
           "--model", "haiku", "--effort", EFFORT, "--output-format", "json"]
    if system:
        cmd += ["--system-prompt", system]
    t0 = time.time()
    for attempt in range(3):
        try:
            p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, cwd=str(B.EMPTY), timeout=timeout)
            d = json.loads(p.stdout)
            if d.get("is_error"):
                raise ValueError(str(d.get("result"))[:200])
            mu = d.get("modelUsage") or {}
            COST["usd"] += d.get("total_cost_usd") or 0
            COST["calls"] += 1
            return {"content": d.get("result", ""), "finish": "stop" if d.get("stop_reason") in (None, "end_turn") else d.get("stop_reason"),
                    "prompt_tokens": sum(m.get("inputTokens", 0) + m.get("cacheReadInputTokens", 0) + m.get("cacheCreationInputTokens", 0) for m in mu.values()),
                    "gen_tokens": sum(m.get("outputTokens", 0) for m in mu.values()), "cost_usd": d.get("total_cost_usd"),
                    "wall_s": round(time.time() - t0, 1)}
        except (json.JSONDecodeError, subprocess.TimeoutExpired, ValueError) as e:
            err = str(e)[-200:]
            time.sleep(5 * (attempt + 1))
    COST["failed"] += 1
    print(f"haiku call failed: {err}", flush=True)
    return {"content": None, "finish": "error", "prompt_tokens": 0, "gen_tokens": 0, "cost_usd": None, "wall_s": round(time.time() - t0, 1)}


def run_engine(prompts, sp, *, system=None, lanes=None, shared_n=None):
    """Drop-in for the tool's run_engine: same (rows, summary, meta) shape, one Haiku call per prompt."""
    t0 = time.time()
    with cf.ThreadPoolExecutor(WORKERS) as ex:
        res = list(ex.map(lambda p: haiku(p, system), prompts))
    rows = [{"i": i, **r} for i, r in enumerate(res)]
    meta = {"wall_s": round(time.time() - t0, 2), "prompt_tokens": sum(r["prompt_tokens"] for r in res),
            "gen_tokens": sum(r["gen_tokens"] for r in res), "cost_usd": round(sum(r["cost_usd"] or 0 for r in res), 5),
            "failed_calls": sum(r["content"] is None for r in res)}
    return rows, {}, meta


def phase_map(a):
    srv = B.load_server()
    srv.run_engine = run_engine                      # ask_sections and _ta_run_groups resolve run_engine at call time
    tasks, by_session = B.load_tasks()
    order, size = B.session_order(by_session)
    arms = a.arms.split(",")
    for sid in order:
        chunks = json.load(open(B.DATA / "chunks" / f"{sid}.json"))
        blocks = [B.chunking.render(c) + "\n\n" for c in chunks]
        for arm in arms:
            d = B.OUT / sid / arm
            if (d / "summary.json").exists():
                continue
            secs = srv._ta_sections(blocks, ARMS[arm])
            usd0, fail0, t0 = COST["usd"], COST["failed"], time.time()
            summary, items = srv.ask_sections(secs, [t["task"] for t in by_session[sid]], thinking="low", verify=True, out_dir=str(d))
            meta = {"session": sid, "arm": arm, "tasks": len(by_session[sid]), "sections": len(secs), "source_tokens": size[sid] // 3,
                    "wall_s": round(time.time() - t0, 1), "cost_usd": round(COST["usd"] - usd0, 5), "failed_calls": COST["failed"] - fail0,
                    **summary["stats"]}
            json.dump(meta, open(d / "meta.json", "w"))
            print(f"{sid} {arm}: sections={len(secs)} items={meta['items']} unverified={meta['dropped_unverified_quote']} "
                  f"failed={meta['failed_calls']} ${meta['cost_usd']} {meta['wall_s']}s", flush=True)


def phase_judge(a):
    tasks, by_session = B.load_tasks()
    B.EMPTY.mkdir(parents=True, exist_ok=True)
    (B.OUT / "deliverables").mkdir(parents=True, exist_ok=True)
    jobs = []
    for sid, ts in by_session.items():
        for arm in a.arms.split(","):
            sj = B.OUT / sid / arm / "summary.json"
            if not sj.exists():
                continue
            for t, entry in zip(ts, json.load(open(sj))["returned"]["tasks"]):
                p = B.OUT / "deliverables" / f"{t['task_id']}.{arm}.json"
                if not p.exists():
                    s = B.summary_text(entry)
                    jobs.append((p, B.EXEC_PROMPT.format(task=t["task"], summary=s), B.tokens(s)))

    def run(job):
        p, prompt, st = job
        r = B.claude(prompt)
        r["summary_tokens"] = st
        if r.get("result"):
            json.dump(r, open(p, "w"))               # an empty or failed judge call is not written, so a rerun retries it
        return p.name, r.get("error")
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for name, err in ex.map(run, jobs):
            print(f"judge {name}{' ERROR ' + str(err)[:100] if err else ''}", flush=True)


def hit(fact, text):
    return bool(re.search(fact["regex"], text or "", re.I))


def phase_report(a):
    tasks, by_session = B.load_tasks()
    base = json.load(open(B.DATA / "baseline_10k.json"))
    prior = json.load(open(B.RESULTS / "counts.json"))
    nf = sum(len(t["facts"]) for t in tasks)
    bfound = {k: {tid: sum(bool(x) for x in base[tid][k]["facts"]) for tid in base} for k in ("jev@10000", "recency@10000", "student17@10000")}
    bfound["inkling lanes-low"] = prior["arms"]["lanes-low"]["per_task"]
    rep = {"tasks": len(tasks), "facts": nf, "model": "claude-haiku-5-5", "effort": EFFORT,
           "baselines": {k: sum(v.values()) for k, v in bfound.items()}, "arms": {}}
    for arm in a.arms.split(","):
        per, stage = {}, {"in_any_verified_item": 0, "in_any_returned_candidate": 0, "in_top_candidate": 0, "in_deliverable": 0}
        cost = wall = sections = items = unver = failed = 0
        missing = []
        for sid, ts in by_session.items():
            d = B.OUT / sid / arm
            if not (d / "summary.json").exists():
                missing.append(sid)
                continue
            m = json.load(open(d / "meta.json"))
            cost += m["cost_usd"]; wall += m["wall_s"]; sections += m["sections"]; items += m["items"]
            unver += m["dropped_unverified_quote"]; failed += m["failed_calls"]
            its = [json.loads(l) for l in open(d / "items.jsonl")]
            ret = json.load(open(d / "summary.json"))["returned"]["tasks"]
            for ti, (t, entry) in enumerate(zip(ts, ret)):
                dp = B.OUT / "deliverables" / f"{t['task_id']}.{arm}.json"
                deliv = json.load(open(dp)).get("result", "") if dp.exists() else None
                cands = entry["candidates"]
                good = [i for i in its if i["task"] == ti and i["quote_ok"]]
                n = 0
                for f in t["facts"]:
                    stage["in_any_verified_item"] += any(hit(f, i["answer"] + " " + i["quote"]) for i in good)
                    stage["in_any_returned_candidate"] += any(hit(f, c["answer"] + " " + c["quote"]) for c in cands)
                    stage["in_top_candidate"] += bool(cands) and hit(f, cands[0]["answer"] + " " + cands[0]["quote"])
                    if deliv is not None:
                        n += hit(f, deliv)
                if deliv is not None:
                    per[t["task_id"]] = n
        stage["in_deliverable"] = sum(per.values())
        e = {"tasks_scored": len(per), "facts_found": sum(per.values()), "stages": stage, "per_task": per, "missing_sessions": missing,
             "map": {"sections": sections, "items": items, "dropped_unverified_quote": unver, "failed_calls": failed,
                     "haiku_cost_usd": round(cost, 4), "wall_s_total": round(wall, 1)}, "vs": {}}
        for k, v in bfound.items():
            ids = [i for i in per if i in v]
            dd = [per[i] - v[i] for i in ids]
            e["vs"][k] = {"total_diff": sum(dd), "ci95": B.boot_ci(dd), "better": sum(x > 0 for x in dd), "worse": sum(x < 0 for x in dd)}
        judge = [json.load(open(B.OUT / "deliverables" / f"{i}.{arm}.json")) for i in per]
        e["judge"] = {"cost_usd": round(sum(j.get("cost_usd") or 0 for j in judge), 4),
                      "input_mean": round(sum(j.get("input_tokens") or 0 for j in judge) / max(1, len(judge))),
                      "summary_tokens_mean": round(sum(j.get("summary_tokens") or 0 for j in judge) / max(1, len(judge)))}
        rep["arms"][arm] = e
    B.RESULTS.mkdir(exist_ok=True)
    json.dump(rep, open(B.RESULTS / "haiku_counts.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in rep.items() if k != "arms"}, indent=1))
    for arm, e in rep["arms"].items():
        print(arm, e["facts_found"], "/", nf, "on", e["tasks_scored"], "tasks; stages", e["stages"], "; map", e["map"], "; judge", e["judge"])
        for k, v in e["vs"].items():
            print(f"   vs {k}: {v['total_diff']:+d} (CI {v['ci95'][0]:+d} to {v['ci95'][1]:+d}) better {v['better']} worse {v['worse']}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("phase", choices=["map", "judge", "report"])
    ap.add_argument("--arms", default="haiku-6k,haiku-60k")
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    B.OUT.mkdir(parents=True, exist_ok=True)
    {"map": phase_map, "judge": phase_judge, "report": phase_report}[a.phase](a)
