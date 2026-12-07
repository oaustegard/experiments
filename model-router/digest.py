"""Text views of a turn: what a hook sees at prompt time, and the hindsight view with the outcome."""


import re

# Lines the current advisors add to a reply: they would leak a prompt-only verdict into either view.
ADVISOR = re.compile(r"^(> ?)?(Model advisor:|↑ effort).*$\n?", re.M)


def clip(s, head, tail=0):
    s = ADVISOR.sub("", s or "").strip()
    if len(s) <= head + tail + 20:
        return s
    return s[:head] + f" […{len(s) - head - tail} chars…] " + (s[-tail:] if tail else "")


def foresight(t, head=1500, tail=400):
    """What is known when the prompt arrives."""
    parts = []
    if t["idx"] == 0:
        parts.append("[first prompt of the session]")
    else:
        parts.append(f"[turn {t['idx'] + 1} of the session]")
        if t.get("prev_prompt"):
            parts.append("previous prompt: " + clip(t["prev_prompt"], 300))
        if t.get("prev_final"):
            parts.append("previous reply ended: " + clip(ADVISOR.sub("", t["prev_final"]).strip()[-500:], 500))
    parts.append("PROMPT: " + clip(t["prompt"], head, tail))
    return "\n".join(parts)


def hindsight(t):
    tools = ", ".join(f"{k}×{v}" for k, v in sorted(t["tools"].items(), key=lambda kv: -kv[1])[:8])
    out = [f"=== TURN id={t['id']} ===", foresight(t), "--- what happened ---",
           f"{t['api_calls']} requests; "
           f"{t['n_tools']} tool calls ({tools}); {t['tool_errors']} tool errors; {t['out_tokens']} output tokens; "
           f"{int(t['dur_s'] or 0)} s; {len(t['files'])} files edited; {len(t['agents'])} subagents"
           + ("; the agent raised its own effort mid-turn" if t["escalated"] else "")
           + ("; interrupted by the user" if t["interrupted"] else "")]
    if t["trace"]:
        out.append("first tool calls:\n  " + "\n  ".join(t["trace"][:22]))
    out.append("final reply: " + clip(t["final_text"], 500, 700))
    out.append("user's next prompt: " + (clip(t["next_prompt"], 400) if t.get("next_prompt") else "(none; session ended)"))
    return "\n".join(out)
