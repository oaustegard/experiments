#!/usr/bin/env python3
"""Outcome check: on swe-ladder's 295 SWE-bench Verified tasks, Haiku 5.5 resolved 256 on its first attempt.
Does anything that reads only the issue text score the 39 failures higher?

    python3 swe_check.py fetch     # issue texts + the incumbent Jev questions -> data/swe.jsonl
"""
import io, json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, "/home/user/claude-workspace/scripts")
import model_advisor as ma
from incumbent import EFFORT, EFFORT_Q

HERE = Path(__file__).parent
RES = HERE.parent / "swe-ladder" / "data" / "runs" / "r1-final" / "results.jsonl"
URL = "https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified/resolve/main/data/test-00000-of-00001.parquet"


def fetch():
    import pandas as pd
    df = pd.read_parquet(io.BytesIO(urllib.request.urlopen(URL, timeout=120).read()))
    issue = dict(zip(df.instance_id, df.problem_statement))
    rows = [json.loads(l) for l in open(RES)]
    ma.TIMEOUT = 30

    def run(r):
        text = issue[r["instance_id"]]
        prompt = f"Fix this issue in the {r['instance_id'].split('__')[0]} repository.\n\n{text}"
        rec = {"id": r["instance_id"], "haiku_resolved": r["resolved"], "prompt": prompt}
        try:
            a = ma._jev({"setting": ("The first message of a Claude Code session. The model works autonomously with tools "
                                     "(shell, files, web, GitHub) for as many turns as the task takes."),
                         "repository": r["instance_id"].split("__")[0], "prompt": prompt[:ma.PROMPT_CHARS]},
                        {"tier": {"type": "choice", "instructions": ma.QUESTION, "criteria": ma.CRITERIA},
                         "judgeable": {"type": "noul", "instructions": ma.JUDGEABLE},
                         "scope": {"type": "choice", "instructions": "How much work will this session take?", "criteria": ma.SCOPE},
                         "effort": {"type": "choice", "instructions": EFFORT_Q, "criteria": EFFORT}})
            rec["jev"] = {"tier": a["tier"]["probabilities"], "judgeable": a["judgeable"]["noul"],
                          "scope": a["scope"]["probabilities"], "effort": a["effort"]["probabilities"]}
        except Exception as e:  # noqa: BLE001
            rec["jev"] = None; rec["err"] = str(e)[:100]
        return rec

    with ThreadPoolExecutor(8) as ex, open(HERE / "data" / "swe.jsonl", "w") as f:
        for rec in ex.map(run, rows):
            f.write(json.dumps(rec) + "\n")
    print("done", len(rows))


if __name__ == "__main__":
    fetch()
