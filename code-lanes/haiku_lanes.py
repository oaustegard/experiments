#!/usr/bin/env python3
"""Haiku as the lane generator: K independent single-round `claude -p --model haiku` samples per task,
same prompt, extraction, visible-test pick rule and hidden scoring as bench.py. Abbreviated side arm.

  CL_MODEL=haiku CL_OUT=code-lanes/out-haiku python3 code-lanes/haiku_lanes.py run [--k 8] [--workers 8]
  CL_MODEL=haiku CL_OUT=code-lanes/out-haiku python3 code-lanes/haiku_lanes.py report
"""
import argparse, json, os, sys
from pathlib import Path

os.environ.setdefault("CL_MODEL", "haiku")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bench as B  # noqa: E402

OUTD = B.OUT / "haiku"


def one(job):
    tid, k = job
    f = OUTD / f"{tid}.{k}.json"
    if f.exists():
        return
    t = B.load(tid)
    r = B.claude(B.base_prompt(t))
    code = B.extract_code(r.get("result", ""), t["lang"])
    rec = {"code": code, "vis": B.score(t, code, "visible"), "hid": B.score(t, code, "hidden"),
           **{x: r.get(x) for x in ("input_tokens", "output_tokens", "wall_s", "error")}}
    B.wj(f, rec)
    print(f"haiku {tid}.{k} vis {rec['vis']['passed']}/{rec['vis']['total']} hid_ok={rec['hid']['all_pass']} out={rec['output_tokens']}", flush=True)


def report(ks):
    solo = json.loads((B.RESULTS / "counts.json").read_text())["arms"]["claude-solo"]["per_task"]
    ids = B.task_ids()
    res = {}
    for n in ks:
        s, miss, inp, outp, calls = 0, [], 0, 0, 0
        wall = 0.0
        for tid in ids:
            c = [json.loads((OUTD / f"{tid}.{k}.json").read_text()) for k in range(n)]
            i, _ = B.pick(c, n)
            ok = c[i]["hid"]["all_pass"]
            s += ok
            if not ok:
                miss.append(tid)
            inp += sum(x["input_tokens"] or 0 for x in c); outp += sum(x["output_tokens"] or 0 for x in c); calls += n
            wall += max(x["wall_s"] or 0 for x in c)       # parallel samples: the slowest sets the task's wall time
        vs = {"better": sum(1 for t in ids if t not in miss and not solo[t]), "worse": sum(1 for t in ids if t in miss and solo[t])}
        res[f"haiku-n{n}"] = {"solved": s, "of": len(ids), "missed": miss, "calls": calls, "input_total": inp, "output_total": outp,
                              "wall_s_if_parallel_per_task_mean": round(wall / len(ids), 1), "vs_claude_solo": vs}
        print(f"haiku N={n}: {s}/{len(ids)} calls={calls} in={inp} out={outp} wall/task~{wall / len(ids):.1f}s vs sonnet-solo {vs} missed={miss}")
    B.wj(B.OUT / "haiku_report.json", res)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("phase", choices=("run", "report"))
    ap.add_argument("--k", type=int, default=8)
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--tasks", nargs="*")
    a = ap.parse_args()
    if a.phase == "run":
        jobs = [(t, k) for t in (a.tasks or B.task_ids()) for k in range(a.k)]
        B.pmap(one, jobs, a.workers)
    else:
        report([n for n in (1, 4, 8) if n <= a.k])


if __name__ == "__main__":
    main()
