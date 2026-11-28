#!/usr/bin/env python3
"""transcript-lanes benchmark (PLAN.md). Three phases, each resumable:

  gpu     lane work for every session: arms lanes-off and lanes-low (map, quote check, pre-screen, rank) and the
          lanes-low-inkling answers. Run it under one exclusive lease:
            python3 -m _lib.gpulease run --exclusive --name transcript-lanes -- env GPULEASE=0 python3 transcript-lanes/bench.py gpu
  judge   the Sonnet judge (claude -p, no tools) writes the deliverable from the task and the summary only
  report  scores, paired differences with bootstrap CIs, Claude tokens per task; writes results/counts.json (counts only)

Private data stays outside this repository: DATA (a clone of the private ctxfilter-data branch) and OUT (summaries, items,
deliverables). Environment: TL_DATA, TL_OUT, TL_EMPTY, INKLING_WORKSPACE, INKLING_BATCH_BIN.
"""
import argparse, concurrent.futures as cf, importlib.util, json, os, random, re, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DATA = Path(os.environ.get("TL_DATA", "/tmp/ctxfilter-data/ane-context-filter/factrecall"))
OUT = Path(os.environ.get("TL_OUT", "/tmp/transcript-lanes-out"))
EMPTY = Path(os.environ.get("TL_EMPTY", "/tmp/transcript-lanes-empty"))
RESULTS = HERE / "results"
JUDGE_MODEL = os.environ.get("TL_JUDGE_MODEL", "sonnet")
CLAUDE_OVERHEAD_TOKENS = 3535      # measured: a trivial `claude -p` call (2 input + 649 cache read + 2,884 cache creation)
ARMS = ("lanes-off", "lanes-low", "lanes-low-inkling")
THINK = {"lanes-off": "off", "lanes-low": "low"}

sys.path.insert(0, str(ROOT / "subagent-context-filter"))
import chunking                      # noqa: E402  (render of a source chunk)


def tokens(s: str) -> int:           # the jevfilter.tokens the baselines used: len / 3 chars per token
    return int(len(s) / 3.0) + 1


def load_server():
    spec = importlib.util.spec_from_file_location("srv", ROOT / "inkling-fact-forwarding" / "tooling" / "inkling_batch_mcp.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def load_tasks():
    tasks = []
    for f in sorted((DATA / "tasks").glob("*.json")):
        tasks += json.load(open(f))
    by_session = {}
    for t in tasks:
        by_session.setdefault(t["task_id"].rsplit("-", 1)[0], []).append(t)
    return tasks, by_session


def session_order(by_session):
    size = {}
    for sid in by_session:
        ch = json.load(open(DATA / "chunks" / f"{sid}.json"))
        size[sid] = sum(c.get("chars", 0) for c in ch)
    return sorted(by_session, key=lambda s: size[s]), size


def sections_for(sid, srv):
    chunks = json.load(open(DATA / "chunks" / f"{sid}.json"))
    blocks = [chunking.render(c) + "\n\n" for c in chunks]
    return srv._ta_sections(blocks, 6000)


def summary_text(entry):
    """What the judge (or the Inkling answer lane) sees for one task: the capped candidates, best first."""
    cands = entry.get("candidates", [])
    if not cands:
        return "(no candidates were found in the transcript)"
    lines = []
    for i, c in enumerate(cands, 1):
        a, b = c["turns"]
        lines.append(f"{i}. answer: {c['answer']}\n   quote: \"{c['quote']}\"\n   where: chunks {a}-{b}; seen in {c['support']} section(s); check: {c['verdict']}")
    return "\n".join(lines)


EXEC_PROMPT = """You are a subagent. The parent agent delegated this task to you:

TASK: {task}

Write the deliverable now, in plain text. Work only from the context below. If a fact you need is not in it, say which fact is missing instead of guessing.

Context: candidate facts a local screening model found in the parent's session transcript, best first. The screening model can be wrong: a quote can be real and still answer a different question or a different moment. A check of YES means a second pass judged that the quote answers the task as asked; NO means it did not.

{summary}"""


def phase_gpu(args):
    srv = load_server()
    tasks, by_session = load_tasks()
    order, size = session_order(by_session)
    if args.sessions:
        order = [s for s in order if s in args.sessions.split(",")]
    if args.limit:
        order = order[: args.limit]
    for sid in order:
        secs = sections_for(sid, srv)
        qtexts = [t["task"] for t in by_session[sid]]
        for arm in ("lanes-off", "lanes-low"):
            d = OUT / sid / arm
            if (d / "summary.json").exists():
                continue
            t0 = time.time()
            summary, _items = srv.ask_sections(secs, qtexts, thinking=THINK[arm], verify=True, out_dir=str(d))
            meta = {"session": sid, "arm": arm, "tasks": len(qtexts), "sections": len(secs), "source_tokens": size[sid] // 3,
                    "wall_s": round(time.time() - t0, 1), **summary["stats"]}
            json.dump(meta, open(d / "meta.json", "w"))
            print(f"{sid} {arm}: sections={len(secs)} wall={meta['wall_s']}s gen={meta['gen_tokens']} items={meta['items']} unverified={meta['dropped_unverified_quote']} cut={meta['truncated_lanes']}", flush=True)
    # lanes-low-inkling: an Inkling lane writes the deliverable from the lanes-low summary, no Claude at all
    todo = []
    for sid in order:
        sj = OUT / sid / "lanes-low" / "summary.json"
        if not sj.exists():
            continue
        ret = json.load(open(sj))["returned"]["tasks"]
        for t, entry in zip(by_session[sid], ret):
            p = OUT / "deliverables" / f"{t['task_id']}.lanes-low-inkling.json"
            if not p.exists():
                todo.append((t, p, EXEC_PROMPT.format(task=t["task"], summary=summary_text(entry))))
    if todo:
        (OUT / "deliverables").mkdir(parents=True, exist_ok=True)
        sp = srv._sampling({"thinking": "low", "deadline_s": 900})
        for g in range(0, len(todo), 48):
            part = todo[g:g + 48]
            t0 = time.time()
            rows, _s, meta = srv.run_engine([x[2] for x in part], sp, lanes=len(part))
            for r in rows:
                t, p, prompt = part[r["i"]]
                json.dump({"result": r.get("content", ""), "gen_tokens": r.get("gen_tokens"), "finish": r.get("finish"),
                           "prompt_tokens": r.get("prompt_tokens"), "wall_s_group": round(time.time() - t0, 1), "group_size": len(part)}, open(p, "w"))
            print(f"lanes-low-inkling: {len(part)} answers in {round(time.time() - t0, 1)}s", flush=True)


def claude(prompt: str, timeout: int = 900) -> dict:
    t = time.time()
    p = subprocess.run(["claude", "-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
                        "--model", JUDGE_MODEL, "--output-format", "json"],
                       input=prompt, capture_output=True, text=True, cwd=str(EMPTY), timeout=timeout)
    try:
        d = json.loads(p.stdout)
    except json.JSONDecodeError:
        return {"result": "", "error": (p.stderr or p.stdout)[-300:], "wall_s": round(time.time() - t, 1)}
    mu = d.get("modelUsage") or {}
    inp = sum(m.get("inputTokens", 0) + m.get("cacheReadInputTokens", 0) + m.get("cacheCreationInputTokens", 0) for m in mu.values())
    out = sum(m.get("outputTokens", 0) for m in mu.values())
    return {"result": d.get("result", ""), "cost_usd": d.get("total_cost_usd"), "wall_s": round(time.time() - t, 1),
            "input_tokens": inp, "output_tokens": out, "is_error": d.get("is_error")}


def phase_judge(args):
    tasks, by_session = load_tasks()
    EMPTY.mkdir(parents=True, exist_ok=True)
    (OUT / "deliverables").mkdir(parents=True, exist_ok=True)
    jobs = []
    for sid, ts in by_session.items():
        for arm in ("lanes-off", "lanes-low"):
            sj = OUT / sid / arm / "summary.json"
            if not sj.exists():
                continue
            ret = json.load(open(sj))["returned"]["tasks"]
            for t, entry in zip(ts, ret):
                p = OUT / "deliverables" / f"{t['task_id']}.{arm}.json"
                if not p.exists():
                    jobs.append((t, arm, p, EXEC_PROMPT.format(task=t["task"], summary=summary_text(entry)), tokens(summary_text(entry))))
    if args.limit:
        jobs = jobs[: args.limit]
    def run(job):
        t, arm, p, prompt, st = job
        r = claude(prompt)
        r["summary_tokens"] = st
        json.dump(r, open(p, "w"))
        return t["task_id"], arm, r.get("input_tokens"), r.get("output_tokens"), r.get("error")
    with cf.ThreadPoolExecutor(args.workers) as ex:
        for tid, arm, i, o, err in ex.map(run, jobs):
            print(f"{tid} {arm}: in={i} out={o}{' ERROR ' + err if err else ''}", flush=True)


def boot_ci(diffs, n=10000, seed=1):
    rng = random.Random(seed)
    k = len(diffs)
    means = sorted(sum(rng.choice(diffs) for _ in range(k)) for _ in range(n))     # sum over tasks = facts out of 232
    return [means[int(0.025 * n)], means[int(0.975 * n) - 1]]


def phase_report(args):
    tasks, by_session = load_tasks()
    base = json.load(open(DATA / "baseline_10k.json"))
    facts = {t["task_id"]: t["facts"] for t in tasks}
    found = {a: {} for a in ARMS}
    toks = {a: {} for a in ARMS}
    for t in tasks:
        for arm in ARMS:
            p = OUT / "deliverables" / f"{t['task_id']}.{arm}.json"
            if not p.exists():
                continue
            d = json.load(open(p))
            found[arm][t["task_id"]] = [bool(re.search(f["regex"], d.get("result", "") or "", re.I)) for f in t["facts"]]
            toks[arm][t["task_id"]] = d
    bfound = {k: {tid: [bool(x) for x in base[tid][k]["facts"]] for tid in base} for k in ("jev@10000", "recency@10000", "student17@10000")}
    rep = {"tasks": len(tasks), "facts": sum(len(t["facts"]) for t in tasks), "arms": {}, "baselines": {}, "judge_overhead_tokens": CLAUDE_OVERHEAD_TOKENS}
    for k, v in bfound.items():
        rep["baselines"][k] = {"facts_found": sum(sum(x) for x in v.values()), "per_task": {tid: sum(x) for tid, x in v.items()}}
    for arm in ARMS:
        ids = [t["task_id"] for t in tasks if t["task_id"] in found[arm]]
        a = {"tasks_scored": len(ids), "facts_found": sum(sum(found[arm][i]) for i in ids), "per_task": {i: sum(found[arm][i]) for i in ids}, "vs_baseline": {}}
        for k, v in bfound.items():
            diffs = [sum(found[arm][i]) - sum(v[i]) for i in ids]
            a["vs_baseline"][k] = {"mean_diff_per_task": round(sum(diffs) / len(diffs), 3), "total_diff": sum(diffs), "ci95_total_diff": boot_ci(diffs),
                                   "tasks_better": sum(1 for d in diffs if d > 0), "tasks_worse": sum(1 for d in diffs if d < 0)}
        if arm != "lanes-low-inkling":
            ins = [toks[arm][i]["input_tokens"] for i in ids if toks[arm][i].get("input_tokens")]
            outs = [toks[arm][i]["output_tokens"] for i in ids if toks[arm][i].get("output_tokens") is not None]
            sts = [toks[arm][i]["summary_tokens"] for i in ids]
            a["claude_tokens_per_task"] = {"n": len(ins), "input_mean": round(sum(ins) / len(ins)) if ins else None, "output_mean": round(sum(outs) / len(outs)) if outs else None,
                                           "input_payload_mean": round(sum(ins) / len(ins) - CLAUDE_OVERHEAD_TOKENS) if ins else None,
                                           "input_total": sum(ins), "output_total": sum(outs), "errors": sum(1 for i in ids if toks[arm][i].get("error")),
                                           "summary_tokens_mean": round(sum(sts) / len(sts)) if sts else None, "summary_tokens_max": max(sts) if sts else None,
                                           "cost_usd_total": round(sum(toks[arm][i].get("cost_usd") or 0 for i in ids), 4)}
        else:
            gens = [toks[arm][i].get("gen_tokens") or 0 for i in ids]
            a["inkling_answer_tokens"] = {"mean": round(sum(gens) / len(gens)) if gens else None, "claude_tokens": 0}
        rep["arms"][arm] = a
    # lane work and wall time per arm, per task (a session's lane totals are shared by its tasks)
    for arm in ("lanes-off", "lanes-low"):
        wall = gen = prompt = nt = sec = calls = unver = items = cut = 0
        per_task = {}
        for sid, ts in by_session.items():
            mp = OUT / sid / arm / "meta.json"
            if not mp.exists():
                continue
            m = json.load(open(mp)); wall += m["wall_s"]; gen += m["gen_tokens"]; prompt += m["prompt_tokens"]; nt += m["tasks"]; sec += m["sections"]
            calls += m["engine_calls"]; unver += m["dropped_unverified_quote"]; items += m["items"]; cut += m["truncated_lanes"]
            for t in ts:
                per_task[t["task_id"]] = {"wall_s": round(m["wall_s"] / m["tasks"], 1), "gen_tokens": round(m["gen_tokens"] / m["tasks"])}
        rep["arms"][arm]["lane_work"] = {"tasks": nt, "sections": sec, "engine_calls": calls, "wall_s_total": round(wall, 1), "wall_s_per_task": round(wall / nt, 1) if nt else None,
                                         "gen_tokens_total": gen, "prompt_tokens_total": prompt, "items": items, "dropped_unverified_quote": unver, "truncated_lanes": cut,
                                         "per_task": per_task}
    # pre-screen quality against the fact regexes (P3), and the judge against the pre-screen
    for arm in ("lanes-off", "lanes-low"):
        ok_yes = ok_all = bad_no = bad_all = 0
        sum_any = sum_top = deliv = over_wrong = over_right = nfacts = 0
        for sid, ts in by_session.items():
            ip, sj = OUT / sid / arm / "items.jsonl", OUT / sid / arm / "summary.json"
            if not ip.exists():
                continue
            for line in open(ip):
                it = json.loads(line)
                if not it["quote_ok"]:
                    continue
                fs = ts[it["task"]]["facts"]
                correct = any(re.search(f["regex"], it["answer"] + " " + it["quote"], re.I) for f in fs)
                if correct:
                    ok_all += 1; ok_yes += it["verdict"] == "YES"
                else:
                    bad_all += 1; bad_no += it["verdict"] != "YES"
            ret = json.load(open(sj))["returned"]["tasks"]
            for t, entry in zip(ts, ret):
                if t["task_id"] not in found[arm]:
                    continue
                cands = entry["candidates"]
                for fi, f in enumerate(t["facts"]):
                    nfacts += 1
                    in_any = any(re.search(f["regex"], c["answer"] + " " + c["quote"], re.I) for c in cands)
                    in_top = bool(cands) and bool(re.search(f["regex"], cands[0]["answer"] + " " + cands[0]["quote"], re.I))
                    d = found[arm][t["task_id"]][fi]
                    sum_any += in_any; sum_top += in_top; deliv += d
                    over_wrong += in_top and not d          # the judge dropped a fact the pre-screen ranked first
                    over_right += d and not in_top          # the judge found the fact below the pre-screen's first choice (or outside it)
        rep["arms"][arm]["prescreen"] = {"items_checked": ok_all + bad_all, "correct_items": ok_all, "correct_kept_pct": round(100 * ok_yes / ok_all, 1) if ok_all else None,
                                         "other_items": bad_all, "other_rejected_pct": round(100 * bad_no / bad_all, 1) if bad_all else None}
        rep["arms"][arm]["summary_vs_deliverable"] = {"facts": nfacts, "in_any_returned_candidate": sum_any, "in_top_candidate": sum_top, "in_deliverable": deliv,
                                                      "judge_dropped_top_candidate_fact": over_wrong, "judge_found_fact_below_top_candidate": over_right}
    # predictions
    L, O, I = rep["arms"].get("lanes-low", {}), rep["arms"].get("lanes-off", {}), rep["arms"].get("lanes-low-inkling", {})
    if L.get("facts_found") is not None:
        rep["predictions"] = {
            "P1_lanes_low_beats_recency_and_within_10_of_jev": L["facts_found"] > rep["baselines"]["recency@10000"]["facts_found"] and L["facts_found"] >= rep["baselines"]["jev@10000"]["facts_found"] - 10,
            "P2_judge_output_under_400_and_payload_input_under_3000": (L["claude_tokens_per_task"]["output_mean"] or 1e9) < 400 and (L["claude_tokens_per_task"]["input_payload_mean"] or 1e9) < 3000,
            "P3_prescreen_keeps_90_and_rejects_40": (L["prescreen"]["correct_kept_pct"] or 0) >= 90 and (L["prescreen"]["other_rejected_pct"] or 0) >= 40,
            "P4_inkling_only_below_judge_arm": I.get("facts_found") is not None and I["facts_found"] < L["facts_found"]}
    RESULTS.mkdir(exist_ok=True)
    json.dump(rep, open(RESULTS / "counts.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in rep.items() if k in ("tasks", "facts", "predictions")}, indent=1))
    for k, v in rep["baselines"].items():
        print(f"baseline {k}: {v['facts_found']}/{rep['facts']}")
    for arm, a in rep["arms"].items():
        print(f"{arm}: facts {a['facts_found']}/{rep['facts']} on {a['tasks_scored']} tasks")
        for k, d in a["vs_baseline"].items():
            print(f"   vs {k}: total diff {d['total_diff']:+d} (95% CI {d['ci95_total_diff'][0]:+d} to {d['ci95_total_diff'][1]:+d}), better {d['tasks_better']} worse {d['tasks_worse']} tasks")
        if "claude_tokens_per_task" in a:
            print("   claude tokens per task:", a["claude_tokens_per_task"])
        if "lane_work" in a:
            lw = a["lane_work"]; print(f"   lane work: {lw['wall_s_per_task']} s/task, {lw['gen_tokens_total']} gen tokens, {lw['sections']} sections, {lw['truncated_lanes']} cut lanes")
        if "prescreen" in a:
            print("   prescreen:", a["prescreen"]); print("   summary vs deliverable:", a["summary_vs_deliverable"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("phase", choices=["gpu", "judge", "report"])
    ap.add_argument("--sessions", help="comma-separated session ids (pilot)")
    ap.add_argument("--limit", type=int, help="gpu: first N sessions by size; judge: first N jobs")
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    {"gpu": phase_gpu, "judge": phase_judge, "report": phase_report}[a.phase](a)
