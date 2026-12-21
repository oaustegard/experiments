#!/usr/bin/env python3
"""One record per human turn from the claude-workspace transcript archive.

A turn is one human-typed prompt plus everything the assistant did until the
next one. Each record holds what a hook sees when the prompt arrives (prompt,
position in the session, the previous exchange) and what the turn turned out to
be (requests, tool calls, errors, output tokens, files edited, subagents,
whether the model raised its own effort, the final reply, the next prompt).

    python3 extract.py [out.jsonl]      # needs /home/user/claude-workspace with its transcripts branch

Output is transcript-derived and stays out of the repo (data/ is gitignored).
"""
import collections, json, re, sys
from datetime import datetime
from pathlib import Path

WS = Path("/home/user/claude-workspace")
sys.path.insert(0, str(WS / "scripts"))
import mine_transcripts  # noqa: E402  latest_sessions, redact
import sessions as sess_mod  # noqa: E402  _blobs

OUT = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).parent / "data" / "turns.jsonl")
SYS = re.compile(r"<system-reminder>.*?</system-reminder>", re.S)
NOT_HUMAN = ("<task-notification", "<side-sessions-event", "<ci-monitor-event", "<child-session-event",
             "[Artifact comment", "<bash-input", "<bash-stdout", "[SYSTEM NOTIFICATION", "<webhook-payload")
PEER = ("<wake", "<relay", "<project_claude_message", "Another Claude session")


def text_of(content):
    if isinstance(content, str):
        return content
    return "\n".join(b.get("text", "") for b in content or [] if isinstance(b, dict) and b.get("type") == "text")


def is_tool_result(content):
    return isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content)


def classify_user(d):
    c = d.get("message", {}).get("content")
    if is_tool_result(c):
        return "tool_result", ""
    t = text_of(c)
    if "[Request interrupted by user" in t:
        return "interrupt", t
    if "<command-name>" in t or "<local-command-stdout>" in t or "<local-command-caveat>" in t:
        return "command", t
    if d.get("isMeta"):
        return "other", t
    t = SYS.sub("", t).strip()
    if not t:
        return "other", ""
    o = d.get("origin") or {}
    if t.startswith(NOT_HUMAN):
        return "other", t
    if t.startswith(PEER) or o.get("kind") == "peer":
        return "peer", t
    if (o.get("subkind") or "").startswith("schedule") or d.get("turnOrigin") == "scheduled":
        return "scheduled", t
    if o.get("kind") == "task-notification":
        return "delegated", t
    return "human", t


def new_turn(d, kind, t, sid, path, idx):
    return dict(kind=kind, sid=sid, path=path, uuid=d.get("uuid"), entry=d.get("entrypoint"), ts=d.get("timestamp"),
                cwd=d.get("cwd"), prompt=t, idx=idx, models=collections.Counter(), efforts=collections.Counter(),
                api_calls=0, tools=collections.Counter(), tool_errors=0, out_tokens=0, in_tokens=0,
                interrupted=False, final_text="", last_ts=d.get("timestamp"), agents=[], files=set(), trace=[],
                escalated=False, first_effort=None, events=[], _pending={})


def session_turns(sid, path, lines):
    cur, turns, decision = None, [], None
    for line in lines:
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("isSidechain"):
            continue
        ty = d.get("type")
        row = d.get("pluginRow") or {}
        if row.get("name") == "effort-escalator.decision":   # stored just before the prompt it rates (since 2026-12-21)
            decision = row.get("data")
        elif ty == "user":
            kind, t = classify_user(d)
            if kind in ("human", "scheduled", "delegated", "peer"):
                cur = new_turn(d, kind, t, sid, path, len(turns))
                cur["escalator"], decision = decision, None
                turns.append(cur)
            elif kind == "interrupt" and cur:
                cur["interrupted"] = True
            elif kind == "tool_result" and cur:
                for b in d["message"]["content"]:
                    if isinstance(b, dict) and b.get("type") == "tool_result":
                        ev = cur["_pending"].pop(b.get("tool_use_id"), None)
                        if b.get("is_error"):
                            cur["tool_errors"] += 1
                            if ev:
                                ev["err"] = True
                cur["last_ts"] = d.get("timestamp") or cur["last_ts"]
        elif ty == "assistant" and cur:
            m = d.get("message", {})
            if m.get("model") == "<synthetic>":
                continue
            cur["api_calls"] += 1
            cur["models"][m.get("model")] += 1
            e = d.get("perTurnEffort") or d.get("effort")
            if e:
                cur["efforts"][str(e)] += 1
                cur["first_effort"] = cur["first_effort"] or str(e)
            u = m.get("usage") or {}
            cur["out_tokens"] += u.get("output_tokens", 0) or 0
            cur["in_tokens"] = max(cur["in_tokens"], (u.get("input_tokens", 0) or 0)
                                   + (u.get("cache_read_input_tokens", 0) or 0)
                                   + (u.get("cache_creation_input_tokens", 0) or 0))
            cur["last_ts"] = d.get("timestamp") or cur["last_ts"]
            for b in m.get("content") or []:
                if b.get("type") == "tool_use":
                    name, inp = b.get("name") or "", b.get("input") or {}
                    cur["tools"][name] += 1
                    if len(cur["events"]) < 40:   # the turn's first tool calls, in order: what an in-flight check sees
                        ev = {"tool": name[-40:], "err": False, "out": cur["out_tokens"],
                              "t": dur(cur["ts"], d.get("timestamp")), "skill": str(inp.get("skill") or "")[:40] if name == "Skill" else None}
                        cur["events"].append(ev)
                        cur["_pending"][b.get("id")] = ev
                    if name in ("Edit", "Write", "NotebookEdit") and inp.get("file_path"):
                        cur["files"].add(inp["file_path"])
                    if name == "Skill" and "escalating-effort" in str(inp.get("skill")):
                        cur["escalated"] = True
                    if name in ("Agent", "Task"):
                        cur["agents"].append({"type": inp.get("subagent_type") or "default", "model": inp.get("model"),
                                              "prompt": str(inp.get("prompt") or "")[:3000],
                                              "description": inp.get("description")})
                    if len(cur["trace"]) < 60:
                        sig = (inp.get("command") or inp.get("file_path") or inp.get("description") or inp.get("pattern")
                               or inp.get("query") or inp.get("skill") or "")
                        cur["trace"].append(name[-40:] + ": " + str(sig)[:100].replace("\n", " "))
                elif b.get("type") == "text" and b.get("text", "").strip():
                    cur["final_text"] = b["text"]
    for i, t in enumerate(turns):
        nxt = turns[i + 1] if i + 1 < len(turns) else None
        t["next_prompt"] = nxt["prompt"][:800] if nxt else None
        t["next_kind"] = nxt["kind"] if nxt else None
        t["prev_final"] = turns[i - 1]["final_text"][-1200:] if i else None
        t["prev_prompt"] = turns[i - 1]["prompt"][:600] if i else None
        t["n_session_turns"] = len(turns)
        t["n_tools"] = sum(t["tools"].values())
        t["files"] = sorted(t["files"])
        t.pop("_pending", None)
        for k in ("models", "efforts", "tools"):
            t[k] = dict(t[k])
    return turns


def dur(a, b):
    try:
        return (datetime.fromisoformat(b.replace("Z", "+00:00")) - datetime.fromisoformat(a.replace("Z", "+00:00"))).total_seconds()
    except (AttributeError, ValueError):
        return None


def main():
    latest = mine_transcripts.latest_sessions()
    by_spec = {f"{c}:{p}": (sid, p) for sid, (c, p) in latest.items()}
    n = 0
    with open(OUT, "w") as o:
        for spec, text in sess_mod._blobs(list(by_spec)):
            if text is None:
                continue
            sid, path = by_spec[spec]
            for t in session_turns(sid, path, text.splitlines()):
                t["id"] = f"{sid[:8]}#{t['idx']}"
                t["dur_s"] = dur(t["ts"], t["last_ts"])
                for k in ("prompt", "final_text"):
                    t[k] = mine_transcripts.redact(t[k])
                o.write(json.dumps(t) + "\n")
                n += 1
    print(n, "turns ->", OUT)


if __name__ == "__main__":
    main()
