#!/usr/bin/env python3
"""Offline tests for transcript_ask: no GPU, the engine is replaced by a fake. Run: python3 test_transcript_ask.py"""
import importlib.util, json, os, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("srv", HERE / "inkling_batch_mcp.py")
srv = importlib.util.module_from_spec(spec); spec.loader.exec_module(srv)

def fake_engine_factory(sections_text):
    """Map lanes answer t1 with a real quote (and one fabricated), t2 with NOT IN; verifier says YES for the real one."""
    def fake(prompts, sp, *, system=None, lanes=None, shared_n=None):
        rows = []
        for i, p in enumerate(prompts):
            if system and system.startswith("You check"):
                rows.append({"i": i, "content": "YES" if "APPLE-42" in p else "NO", "finish": "stop", "prompt_tokens": 10, "gen_tokens": 1})
                continue
            lines = []
            if "APPLE-42" in p.split("Answer every task now.")[0]:
                lines.append(json.dumps({"q": "t1", "answer": "APPLE-42", "quote": "the code is APPLE-42 today"}))
            lines.append(json.dumps({"q": "t1", "answer": "BANANA-7", "quote": "text that is not in the section"}))
            lines.append(json.dumps({"q": "t2", "answer": "NOT IN THIS SECTION", "quote": ""}))
            rows.append({"i": i, "content": "\n".join(lines), "finish": "stop", "prompt_tokens": 100, "gen_tokens": 30})
        return rows, {}, {"wall_s": 1.0, "prompt_tokens": 100 * len(prompts), "gen_tokens": 30 * len(prompts)}
    return fake

def test_sections_never_split_a_block():
    blocks = [f"### turn {i}\n" + "x" * 500 + "\n" for i in range(20)]
    secs = srv._ta_sections(blocks, 1000)       # 3,000 chars per section
    assert sum(s["last"] - s["first"] + 1 for s in secs) == 20
    assert all(secs[k]["last"] + 1 == secs[k + 1]["first"] for k in range(len(secs) - 1))
    assert all(len(s["text"]) <= 3000 + 520 for s in secs)

def test_quote_check_accepts_ordered_fragments_only():
    t = "alpha beta gamma delta epsilon zeta eta theta"
    assert srv._ta_quote_ok("alpha beta gamma", t)
    assert srv._ta_quote_ok("alpha beta ... epsilon zeta", t)          # elided, fragments verbatim and in order
    assert srv._ta_quote_ok("alpha beta … zeta eta theta", t)
    assert not srv._ta_quote_ok("epsilon zeta ... alpha beta", t)       # out of order
    assert not srv._ta_quote_ok("alpha beta ... something invented", t)
    assert not srv._ta_quote_ok("a ... b", t)                           # nothing of 8 characters or more

def test_scrub_hides_secrets():
    assert "ghp_" not in srv._ta_scrub("token ghp_" + "a" * 36 + " end")

def test_ask_sections_ranks_drops_and_caps():
    secs = [{"id": 0, "first": 0, "last": 1, "text": "intro text"},
            {"id": 1, "first": 2, "last": 3, "text": "noise the code is APPLE-42 today more noise"},
            {"id": 2, "first": 4, "last": 5, "text": "the code is APPLE-42 today again"}]
    srv.run_engine = fake_engine_factory(None)
    with tempfile.TemporaryDirectory() as d:
        summary, items = srv.ask_sections(secs, ["What is the code?", "Who left?"], thinking="off", verify=True, out_dir=d)
        st = summary["stats"]
        assert st["dropped_unverified_quote"] == 3, st           # BANANA-7 in all three sections
        assert st["items"] == 5 and st["not_in_section"] == 3, st   # 2 real + 3 fabricated, 3 NOT IN (t2 x3)
        c = summary["tasks"][0]["candidates"]
        assert len(c) == 1 and c[0]["answer"] == "APPLE-42" and c[0]["verdict"] == "YES" and c[0]["support"] == 2 and c[0]["section"] == 2
        assert summary["tasks"][1]["candidates"] == []
        assert os.path.isfile(summary["files"]["items"]) and os.path.isfile(summary["files"]["summary"])
        assert len(open(summary["files"]["items"]).read().splitlines()) == 5
        assert len(json.dumps(summary)) / srv.CHARS_PER_TOKEN <= srv.TA_SUMMARY_TOKEN_CAP

def test_summary_is_capped_for_many_candidates():
    tasks_out = [{"task": f"task {i}", "candidates": [{"answer": "a" * 60, "quote": "q" * 200, "section": k, "turns": [1, 2], "verdict": "YES", "support": 2} for k in range(3)]}
                 for i in range(20)]
    s = srv._ta_cap_summary(tasks_out, {"items": "x", "summary": "y"}, {"sections": 9})
    assert len(json.dumps(s)) / srv.CHARS_PER_TOKEN <= srv.TA_SUMMARY_TOKEN_CAP * 1.05

def test_transcript_must_be_in_workspace():
    os.environ["INKLING_WORKSPACE"] = tempfile.gettempdir()
    try:
        srv._ta_resolve_transcript("/etc/hosts")
    except srv.ToolInputError:
        return
    raise AssertionError("a path outside the workspace was accepted")

def test_render_turns_from_jsonl():
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "t.jsonl")
        recs = [{"type": "user", "message": {"content": "hello"}},
                {"type": "assistant", "message": {"content": [{"type": "text", "text": "hi"}, {"type": "tool_use", "name": "Bash", "input": {"command": "ls"}}]}},
                {"type": "system", "message": {"content": "skip me"}}]
        open(p, "w").write("\n".join(json.dumps(r) for r in recs))
        turns = srv._ta_render_turns(p)
        assert len(turns) == 2 and "[tool_use Bash]" in turns[1] and "skip me" not in "".join(turns)

if __name__ == "__main__":
    fails = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn(); print("ok  ", name)
            except Exception as e:
                fails += 1; print("FAIL", name, type(e).__name__, e)
    sys.exit(1 if fails else 0)
