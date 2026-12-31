"""Compare verify_patch's semi-formal prompt with a plain review prompt, one patch per call, no tools.

usage: run.py MODEL REPS [EDIT ...]     Resumes: calls already in calls-MODEL.jsonl are skipped.
"""
import ast, concurrent.futures, json, pathlib, re, subprocess, sys, tempfile, time
HERE = pathlib.Path(__file__).parent; sys.path.insert(0, str(HERE.parent))
from check_edits import SRC, diff, edited
from edits import E
SEMI = ast.literal_eval(re.search(r'_TEMPLATE = ("""[\s\S]*?""")', (HERE / "verify_patch.py").read_text()).group(1))
END = SEMI[SEMI.index("At the end, output EXACTLY"):]          # output lines, description, patch and context, shared by both prompts
PROMPTS = {"semiformal": SEMI, "plain": "Review this patch for correctness.\n\n" + END}
def context(key):
    """The file's imports and the 80 lines each side of the change, before the patch."""
    f, a, b = edited(key); L = a.splitlines(); at = a[:a.index(E[key][1])].count("\n")
    top = [l for l in L[:90] if re.match(r"(from|import) |    \w+,$|\)$", l)]
    return f"packaging/{f}, imports:\n" + "\n".join(top) + f"\n\npackaging/{f}, lines {max(0, at-80)+1}-{at+80}, before the patch:\n" + "\n".join(L[max(0, at-80):at+80])
def call(model, arm, key, rep):
    p = PROMPTS[arm].format(description="Small refactor. No change in behaviour intended.", patch=diff(key), context=context(key))
    t = time.time()
    with tempfile.TemporaryDirectory() as d:
        r = subprocess.run(["claude", "-p", "--model", model, "--tools", "", "--system-prompt", "You are a helpful assistant.", "--setting-sources", "", "--strict-mcp-config",
                            "--output-format", "json", "--no-session-persistence"], input=p, cwd=d, capture_output=True, text=True, timeout=600)
    j = json.loads(r.stdout); text = j.get("result") or ""
    v = re.search(r"VERDICT:\s*\*{0,2}([\w_]+)", text)          # the utility's own pattern
    return dict(model=model, arm=arm, edit=key, rep=rep, verdict=v.group(1) if v else "PARSE_FAIL", cost=j.get("total_cost_usd"),
                out=j.get("usage", {}).get("output_tokens"), seconds=round(time.time() - t, 1), error=j.get("is_error"), text=text)
if __name__ == "__main__":
    model, reps, keys = sys.argv[1], int(sys.argv[2]), sys.argv[3:] or list(E)
    F = HERE / f"calls-{model}.jsonl"; done = {(c["arm"], c["edit"], c["rep"]) for c in map(json.loads, F.read_text().splitlines())} if F.exists() else set()
    todo = [(a, k, r) for r in range(reps) for k in keys for a in PROMPTS if (a, k, r) not in done]
    with concurrent.futures.ThreadPoolExecutor(8) as ex, F.open("a") as out:
        for f in concurrent.futures.as_completed([ex.submit(call, model, *t) for t in todo]):
            try: c = f.result()
            except Exception as e: print("failed:", type(e).__name__, str(e)[:200]); continue
            if c["error"]: print("error:", c["text"][:200]); continue
            out.write(json.dumps(c) + "\n"); out.flush()
