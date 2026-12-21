#!/usr/bin/env python3
"""Observable outcomes from the transcript archive, for labels that do not depend on a judge's opinion.

One row per Agent call the main loop made in a human turn, written to data/dispatches.jsonl (transcript-derived,
gitignored): subagent type, the model that ran it (resolvedModel), status, tokens, and what the parent did next:
the text it wrote after the result, the tools it called, and whether it dispatched a task with the same description later in
the same turn (a redo), on which model. Turn-level outcomes come from extract.py's turns (next prompt,
interruption, tool errors, mid-turn escalation, effort).

    python3 outcomes.py        # needs /home/user/claude-workspace with its transcripts branch
"""
import json, re, sys
from pathlib import Path

WS = Path("/home/user/claude-workspace")
sys.path.insert(0, str(WS / "scripts"))
import mine_transcripts  # noqa: E402
import sessions as sess_mod  # noqa: E402
from extract import classify_user, text_of  # noqa: E402

HERE = Path(__file__).parent
TIER = lambda m: next((t for t in ("haiku", "sonnet", "opus", "fable") if t in (m or "").lower()), None)
WORD = re.compile(r"[a-z0-9_]{3,}")


def words(s):
    return set(WORD.findall((s or "").lower()))


def jaccard(a, b):
    return len(a & b) / max(1, len(a | b))


def session_dispatches(sid, lines):
    turns, cur, calls, waiting = [], None, {}, {}
    for line in lines:
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("isSidechain"):
            continue
        ty = d.get("type")
        if waiting and ty != "assistant":    # a background agent's completion arrives later, naming its agentId
            for aid in [a for a in waiting if a in line]:
                c = waiting.pop(aid)
                if d.get("toolUseResult") and (d["toolUseResult"] or {}).get("status") == "async_launched":
                    waiting[aid] = c; continue
                c["_open"] = True; c["completed_late"] = True
                c["report"] = text_of(d.get("message", {}).get("content"))[:1500] or line[:1500]
        if ty == "user":
            kind, t = classify_user(d)
            if kind == "human":
                cur = {"sid": sid, "idx": len(turns), "ts": d.get("timestamp"), "prompt": t[:600], "dispatches": [],
                       "parent_model": None}
                turns.append(cur)
            elif kind == "tool_result" and cur:
                tr = d.get("toolUseResult") if isinstance(d.get("toolUseResult"), dict) else {}
                for b in d["message"]["content"]:
                    if isinstance(b, dict) and b.get("type") == "tool_result" and b.get("tool_use_id") in calls:
                        c = calls.pop(b["tool_use_id"])
                        c.update(is_error=bool(b.get("is_error")), status=tr.get("status"),
                                 model=tr.get("resolvedModel") or c["model"], tokens=tr.get("totalTokens"),
                                 tool_uses=tr.get("totalToolUseCount"), ms=tr.get("totalDurationMs"),
                                 report=str(tr.get("handbackReport") or text_of(b.get("content")))[:1500],
                                 result_seq=c["seq"])
                        if tr.get("status") == "async_launched" and tr.get("agentId"):
                            waiting[tr["agentId"]] = c
                        else:
                            c["_open"] = True
        elif ty == "assistant" and cur:
            m = d.get("message", {})
            if m.get("model") and m.get("model") != "<synthetic>":
                cur["parent_model"] = cur["parent_model"] or m["model"]
            for b in m.get("content") or []:
                if b.get("type") == "text" and b.get("text", "").strip():
                    for c in cur["dispatches"]:      # the parent's words after each finished dispatch
                        if c.get("_open") and not c.get("after"):
                            c["after"] = b["text"][:1200]
                if b.get("type") == "tool_use":
                    for c in cur["dispatches"]:
                        if c.get("_open"):
                            c.setdefault("after_tools", []).append(b.get("name", "")[-40:])
                    if b.get("name") in ("Agent", "Task"):
                        inp = b.get("input") or {}
                        w = words(inp.get("prompt"))
                        for e in cur["dispatches"]:      # a redo: the same description sent again after the first one's result came back
                            if e.get("_open") and inp.get("description") and inp.get("description") == e["description"]:
                                e.setdefault("redo_models", []).append(inp.get("model") or "inherit")
                        c = {"id": f"{sid[:8]}#{cur['idx']}.{len(cur['dispatches'])}", "type": inp.get("subagent_type") or "default",
                             "model": inp.get("model"), "description": inp.get("description"), "prompt": str(inp.get("prompt") or "")[:3000],
                             "prompt_chars": len(str(inp.get("prompt") or "")), "background": bool(inp.get("run_in_background")),
                             "seq": len(cur["dispatches"])}
                        cur["dispatches"].append(c)
                        calls[b.get("id")] = c
    out = []
    for t in turns:
        ds = t["dispatches"]
        for c in ds:
            c.pop("_open", None)
            later = c.setdefault("redo_models", [])
            c["redo"] = bool(later)
            rank = lambda m: ["haiku", "sonnet", "opus", "fable"].index(TIER(m)) if TIER(m) else None
            c["redo_stronger"] = any(rank(m) is not None and rank(c.get("model")) is not None and rank(m) > rank(c.get("model"))
                                     for m in later)
            c["after_tools"] = c.get("after_tools", [])[:12]
            c.update(sid=t["sid"], turn=f"{t['sid'][:8]}#{t['idx']}", ts=t["ts"], parent_model=t["parent_model"])
            out.append(c)
    return out


def main():
    latest = mine_transcripts.latest_sessions()
    by_spec = {f"{c}:{p}": sid for sid, (c, p) in latest.items()}
    n = 0
    with open(HERE / "data" / "dispatches.jsonl", "w") as o:
        for spec, text in sess_mod._blobs(list(by_spec)):
            if text is None:
                continue
            for c in session_dispatches(by_spec[spec], text.splitlines()):
                for k in ("prompt", "report", "after"):
                    c[k] = mine_transcripts.redact(c.get(k) or "")
                o.write(json.dumps(c) + "\n"); n += 1
    print(n, "dispatches")


if __name__ == "__main__":
    main()
