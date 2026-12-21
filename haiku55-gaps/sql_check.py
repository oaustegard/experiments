"""The SQL example prompt with and without its two worked examples, on the eight questions of downskill-shots.

    python3 sql_check.py      # resumes from sql.jsonl, then grades; writes sql.json
"""
import collections
import concurrent.futures as cf
import importlib.util
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import calls

from _lib.paths import experiment

SHOTS = experiment("downskill-shots")
sys.path[:0] = [str(SHOTS), str(SHOTS / "round4")]
import build
import fixture as F
import grade as G

spec = importlib.util.spec_from_file_location("round4_run", SHOTS / "round4" / "run.py")
R4 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R4)
LOG = HERE / "sql.jsonl"
WITH = (SHOTS / "round4" / "sql-shipped.txt").read_text()
PROMPTS = {"examples": WITH, "rules_only": re.sub(r"<examples>.*?</examples>\n+", "", WITH, flags=re.DOTALL)}
PLAN = [("claude-haiku-5-5", "low", 6), ("claude-haiku-5-5", "medium", 6), ("claude-sonnet-5-6", "medium", 3)]


def main() -> None:
    assert "<example" not in PROMPTS["rules_only"]
    rows = [json.loads(x) for x in LOG.read_text().splitlines()] if LOG.exists() else []
    done = {(r["model"], r["effort"], r["arm"], r["rep"]) for r in rows}
    todo = [(m, e, a, i) for m, e, n in PLAN for a in PROMPTS for i in range(n) if (m, e, a, i) not in done]

    def one(j):
        r = calls.call(j[0], j[1], PROMPTS[j[2]])
        return {"model": j[0], "effort": j[1], "arm": j[2], "rep": j[3], **r} if not r["error"] and r["ran_as"] == [[j[0], j[1]]] else None
    with cf.ThreadPoolExecutor(20) as ex, LOG.open("a") as f:
        for r in ex.map(one, todo):
            if r:
                rows.append(r)
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    build.build_db(G.DB)
    F.SQL = [(i, q, R4.SHIPPED_GOLD.get(i, g), k, n) for i, q, g, k, n in F.SQL]
    tab, miss = collections.defaultdict(lambda: [0, 0]), collections.Counter()
    for r in rows:
        for i, it in G.grade_sql(r["reply"])[0].items():
            k = f"{r['model'].split('-')[1]}-{r['effort']} {r['arm']}"
            tab[k][0] += it["ok"]
            tab[k][1] += 1
            miss[f"{k} Q{i}"] += not it["ok"]
    out = {"right": {k: f"{a}/{b}" for k, (a, b) in sorted(tab.items())}, "misses": {k: v for k, v in sorted(miss.items()) if v}, "usd": round(sum(r["usd"] for r in rows), 3)}
    (HERE / "sql.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
