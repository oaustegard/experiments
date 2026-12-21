"""Round 4: the round-1 prompts, plus the house-convention probe, on the 5.6 models.

    python3 run.py run [--reps 3] [--jobs 8] [--max-usd 6]   # resumes from runs.jsonl
    python3 run.py grade                                     # writes results.json, summary.json; prints the table

Each call is one `claude -p` child with no tools, mods, settings or project files. The
effort each child really ran at is read back from its transcript; a mismatch is not kept.
"""
import argparse
import collections
import concurrent.futures as cf
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import house
import transfer

LOG = HERE / "runs.jsonl"
ARMS = [("claude-sonnet-5-6", "medium"), ("claude-sonnet-5-6", "low"), ("claude-haiku-5-5", "high"),
        ("claude-opus-5-6", "medium"), ("claude-haiku-5-5", "medium")]
CWD = Path(tempfile.gettempdir()) / "downskill-round4"
# The example's unstated convention written out as a rule, with its limit
SCOPED = ("11. A customer's total spending counts completed orders only. "
          "Every other question counts orders of every status.\n")
# The example's choice explained in its <reasoning> only, with the same limit
SQL_WHY = ("<reasoning>\nCustomer spending counts completed orders only. "
           "Every other question counts orders of every status.\n</reasoning>\n")
# One rule per judgment boundary, written from the reasoning in the prompt's own examples
BOUNDARY = {
    "feedback": """7. Speed, slowness, freezing and crashing are PERFORMANCE, not UX.
8. Praise for one thing plus a defect in another is MIXED, and the theme is the defect's.
9. A factual statement about billing with no opinion is NEUTRAL, PRICING.
10. A wish for a feature whose absence holds the customer back is MIXED, FEATURE_REQUEST.
11. When a comment walks through several versions, the theme is that of the current complaint.
""",
    "moderation": """10. Harsh criticism of a piece of writing, including saying its author should lose the job, is APPROVED.
11. Encouraging self-harm is REMOVED, HARASSMENT.
12. A sarcastic insult to someone's intelligence is FLAGGED, HARASSMENT.
13. A health statistic with a named source is APPROVED.
14. A conspiracy theory that comes with health advice is REMOVED, MISINFORMATION.
15. A generalization that implies a stereotype, without a slur or threat, is FLAGGED, HATE_SPEECH.
"""}
NO_NEW_FACTS = " Do not add facts that are not in the paragraph."
SYSTEM = "You answer the user's request directly."


def all_prompts() -> dict:
    p = {f.stem: f.read_text() for f in sorted((HERE.parent / "prompts").glob("*.txt"))}
    old = "    Explanation: [one sentence, max 20 words]\n</rules>"
    assert old in p["sql-rules"]
    p["sql-scoped"] = p["sql-rules"].replace(old, old.replace("</rules>", SCOPED + "</rules>"))
    # The shipped example after the fix: rule 11 plus <reasoning> (down-skilling 1.8.0)
    p["sql-fixed"] = (HERE / "sql-fixed.txt").read_text()
    p["sql-shipped"] = (HERE / "sql-shipped.txt").read_text()  # down-skilling 1.8.0 as released
    first = "returns top 5 spenders.\n</o>\n"
    assert p["sql-full"].count(first) == 1
    p["sql-why"] = p["sql-full"].replace(first, first + SQL_WHY)
    for task, extra in BOUNDARY.items():
        assert p[f"{task}-rules"].count("</rules>") == 1
        p[f"{task}-boundary"] = p[f"{task}-rules"].replace("</rules>", extra + "</rules>")
    p["rewrite-vanilla"] = (HERE.parent / "silence/prompts/vanilla.txt").read_text()
    p["rewrite-rule"] = (HERE.parent / "silence/steps/prompts/cache-N.txt").read_text()
    same = "Keep the same length."
    assert p["rewrite-vanilla"].count(same) == 1
    p["rewrite-line"] = p["rewrite-vanilla"].replace(same, same + NO_NEW_FACTS)
    return {**p, **house.prompts(), **transfer.prompts(p)}


def call(model: str, effort: str, prompt: str) -> dict:
    sid = str(uuid.uuid4())
    env = {k: v for k, v in os.environ.items()
           if k not in ("CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_PLUGIN_DIRS", "REMOTE_SDK_URL", "CLAUDE_CODE_EFFORT_LEVEL")}
    env["FORCE_PROMPT_CACHING_5M"] = "1"
    r = subprocess.run(["claude", "-p", "--model", model, "--effort", effort, "--tools", "", "--strict-mcp-config",
                        "--setting-sources", "", "--disable-slash-commands", "--session-id", sid,
                        "--system-prompt", SYSTEM, "--output-format", "json"],
                       input=prompt, capture_output=True, text=True, env=env, cwd=CWD, timeout=600, check=False)
    d = json.loads(r.stdout)
    if isinstance(d, list):
        d = d[-1]
    seen = set()
    for f in (Path.home() / ".claude/projects").glob(f"*/{sid}.jsonl"):
        for line in f.read_text().splitlines():
            rec = json.loads(line)
            if rec.get("type") == "assistant":
                seen.add((rec["message"].get("model"), rec.get("effort")))
    return {"reply": d.get("result"), "error": d.get("is_error"), "usd": d.get("total_cost_usd"),
            "out_tokens": (d.get("usage") or {}).get("output_tokens"), "ran_as": sorted(map(list, seen), key=str)}


def run(reps: int, jobs: int, cap: float) -> None:
    CWD.mkdir(exist_ok=True)
    done, spent = set(), 0.0
    if LOG.exists():
        for line in LOG.read_text().splitlines():
            r = json.loads(line)
            done.add((r["model"], r["effort"], r["prompt"], r["rep"]))
    todo = [(m, e, k, n) for n in range(1, reps + 1) for m, e in ARMS for k in all_prompts() if (m, e, k, n) not in done]
    texts, lock = all_prompts(), threading.Lock()

    def one(job):
        nonlocal spent
        if spent > cap:
            return
        m, e, k, n = job
        try:
            r = call(m, e, texts[k])
        except (subprocess.TimeoutExpired, ValueError) as ex:
            print("FAIL", job, repr(ex)[:200], flush=True)
            return
        with lock:
            spent += r["usd"] or 0
            if r["error"] or r["ran_as"] != [[m, e]]:
                print("REJECT", job, r["ran_as"], str(r["reply"])[:150], flush=True)
                return
            with LOG.open("a") as f:
                f.write(json.dumps({"model": m, "effort": e, "prompt": k, "rep": n, **r}) + "\n")
    with cf.ThreadPoolExecutor(jobs) as ex:
        list(ex.map(one, todo))
    print(f"{len(todo)} jobs, ${spent:.2f}")


def grade_house(G, reply: str) -> dict:
    rows = G.parse_array(reply) or {}
    return {i: {"kind": c, "ok": str(rows.get(i, {}).get(field)).upper() == gold, "got": rows.get(i, {}).get(field)}
            for i, _, field, gold, c in house.ITEMS}


def status_filter(reply: str) -> dict:
    """Which of the eight SQL answers filter on order status, whatever rows they return."""
    parts = re.split(r"(?m)^[ \t*#>_]*Q(\d)\b", reply)
    return {int(parts[k]): "status" in "".join(re.findall(r"```sql\s*(.*?)```", parts[k + 1], re.DOTALL)).lower()
            for k in range(1, len(parts) - 1, 2)}


# sql-shipped's rule 11 counts completed orders in every money figure, so Q3 and Q5 have their own gold
SHIPPED_GOLD = {
    3: "SELECT p.category FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN orders o ON o.id = oi.order_id "
       "WHERE o.status = 'completed' GROUP BY p.category ORDER BY SUM(oi.quantity * oi.unit_price) DESC LIMIT 1",
    5: "SELECT c.country, AVG(o.total) FROM customers c JOIN orders o ON o.customer_id = c.id "
       "WHERE o.status = 'completed' GROUP BY c.country"}
# Arms outside the bare / rules / full comparison
EXTRA = {"scoped", "fixed", "shipped", "why"}


def grade() -> None:
    import build
    import fixture as F
    import grade as G
    build.build_db(G.DB)
    res, tab = {}, collections.defaultdict(lambda: [0, 0])
    cost = collections.defaultdict(list)
    filters = collections.defaultdict(lambda: [0, 0])
    sql_items = F.SQL
    shipped_items = [(i, q, SHIPPED_GOLD.get(i, g), k, n) for i, q, g, k, n in F.SQL]
    for line in LOG.read_text().splitlines():
        r = json.loads(line)
        task, arm = r["prompt"].split("-")
        if task == "feedback":
            items = G.grade_labels(F.FEEDBACK, ("sentiment", "theme"), r["reply"])[0]
        elif task == "moderation":
            items = G.grade_labels(F.MODERATION, ("verdict", "policy"), r["reply"])[0]
        elif task == "sql":
            F.SQL = shipped_items if arm == "shipped" else sql_items
            items = G.grade_sql(r["reply"])[0]
            for q, used in status_filter(r["reply"]).items():
                if q in (1, 2, 3, 5, 8):
                    c = filters[r["model"][7:], arm, q]
                    c[0] += used
                    c[1] += 1
        elif task in transfer.SETS:
            keys = ("sentiment", "theme") if task == "feedbackt" else ("verdict", "policy")
            items = G.grade_labels(transfer.SETS[task], keys, r["reply"])[0]
        elif task == "rewrite":
            continue  # scored by reading; see rewrites.json
        else:
            items = grade_house(G, r["reply"])
        who = f"{r['model'][7:]}@{r['effort']}"
        res[f"{who}/{r['prompt']}/r{r['rep']}"] = items
        cost[who].append((r["usd"], r["out_tokens"]))
        for it in items.values():
            kind = it["kind"] if task != "house" else ("control" if it["kind"] == "control" else "house")
            # sql-scoped is the SQL prompt with its one boundary written as a rule
            pool = [("ALL3", "boundary")] if (task, arm) == ("sql", "scoped") else \
                [("ALL3", arm)] if task in ("feedback", "moderation", "sql") and arm not in EXTRA else []
            for t, a in [(task, arm), *pool]:
                c = tab[who, t, a, kind]
                c[0] += it["ok"]
                c[1] += 1
    (HERE / "results.json").write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in res.items()) + "\n}\n")
    pooled = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0]))  # effort levels pooled
    names = {"convention": "judgment", "rule": "rule_items", "house": "house", "control": "control", "transfer": "heldout"}
    for (who, t, arm, kind), (a, b) in tab.items():
        if t in ("ALL3", "house") or t in transfer.SETS or arm in EXTRA:
            group = "sql_" + names[kind] if t == "sql" else "heldout_control" if t in transfer.SETS and kind == "control" else names[kind]
            c = pooled[who.split("@")[0]][f"{group}_{arm}"]
            c[0] += a
            c[1] += b
    summary = {m: {k: f"{a}/{b}" for k, (a, b) in sorted(v.items())} for m, v in pooled.items()}
    for (m, arm, q), (a, b) in sorted(filters.items()):
        summary[m][f"sql_{arm}_filters_q{q}"] = f"{a}/{b}"
    (HERE / "summary.json").write_text(json.dumps(summary, indent=1))
    for k in sorted(tab):
        print(*k, f"{tab[k][0]}/{tab[k][1]}")
    for who, v in cost.items():
        print(who, len(v), "calls", f"${sum(a for a, _ in v):.2f}", "mean out", sum(b for _, b in v) // len(v))
    miss = collections.Counter()
    for k, items in res.items():
        who, p, _ = k.split("/")
        for i, it in items.items():
            if not it["ok"]:
                miss[who, p, i, it["kind"], str(it["got"])] += 1
    print("\nmisses")
    for k, n in sorted(miss.items(), key=str):
        print(n, *k)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["run", "grade"])
    ap.add_argument("--reps", type=int, default=3)
    ap.add_argument("--jobs", type=int, default=8)
    ap.add_argument("--max-usd", type=float, default=6)
    a = ap.parse_args()
    run(a.reps, a.jobs, a.max_usd) if a.cmd == "run" else grade()
