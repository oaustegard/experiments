"""Build line-relevance samples from public agent trajectories.

One sample per long tool output: query = the agent's text and tool call that
produced it; lines = the output; silver = 1 for a line whose distinctive content
the agent used in its next K assistant turns (hindsight use), else 0.

Source: nebius/SWE-rebench-openhands-trajectories (CC-BY-4.0), read by row group
over HfFileSystem so the 2 GB parquet is never downloaded whole.

usage: extract.py --row-groups 0 1 2 --out data/samples.jsonl.gz
"""
import argparse, gzip, json, re, sys
from collections import Counter
import pyarrow.parquet as pq
from huggingface_hub import HfFileSystem

SRC = "datasets/nebius/SWE-rebench-openhands-trajectories/trajectories.parquet"
K_FUTURE = 4
MIN_LINES, MAX_LINES = 20, 400
TOK = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(?:[./:][A-Za-z0-9_]+)*|\d{3,}")
LINENO = re.compile(r"^\s*\d+\t")


def call_text(tc):
    f = tc.get("function", {})
    try:
        a = json.loads(f.get("arguments") or "{}")
    except json.JSONDecodeError:
        a = {"raw": f.get("arguments")}
    name = f.get("name", "")
    if name == "execute_bash":
        return name, "$ " + str(a.get("command", ""))
    if name == "str_replace_editor":
        bits = [str(a.get("command", "")), str(a.get("path", ""))]
        if a.get("view_range"):
            bits.append(str(a["view_range"]))
        for k in ("old_str", "new_str", "file_text"):
            if a.get(k):
                bits.append(f"{k}:\n{a[k]}")
        return name, " ".join(bits[:3]) + ("\n" + "\n".join(bits[3:]) if len(bits) > 3 else "")
    if name == "think":
        return name, "thought: " + str(a.get("thought", ""))
    return name, f"{name} " + json.dumps(a)[:2000]


def assistant_text(m):
    parts = [m.get("content") or ""]
    for tc in m.get("tool_calls") or []:
        parts.append(call_text(tc)[1])
    return "\n".join(p for p in parts if p)


WORD = re.compile(r"[A-Za-z]{3,}")


def silver(lines, query, future, repo="", boiler=frozenset()):
    """1 = the agent used this line later. Two rules:
    verbatim: the stripped line (>= 12 chars, editor line number removed) occurs in the future text;
    token: the line holds a token that occurs in at most max(2, 5% of lines) lines of the output,
    is >= 4 chars, appears in the future text and not in the query."""
    fut = future
    futtoks = set(TOK.findall(fut))
    qtoks = set(TOK.findall(query))
    rparts = [p.lower() for p in re.split(r"[/_.\-]+", repo) if len(p) >= 4] + ["workspace", "testbed"]
    norm = [LINENO.sub("", l).strip() for l in lines]
    toks = [set(TOK.findall(n)) for n in norm]
    df = Counter(t for ts in toks for t in ts)
    cap = max(2, int(0.05 * len(lines)))
    lab = []
    for n, ts in zip(norm, toks):
        if n in boiler:
            lab.append(0); continue
        if len(n) >= 12 and len(WORD.findall(n)) >= 2 and n in fut:
            lab.append(1); continue
        hit = any(len(t) >= 4 and df[t] <= cap and t in futtoks and t not in qtoks
                  and not any(r in t.lower() for r in rparts) for t in ts)
        lab.append(int(hit))
    return lab


def samples_from(row):
    traj = row["trajectory"]
    out = []
    for i, m in enumerate(traj):
        if m["role"] != "tool" or m.get("name") not in ("execute_bash", "str_replace_editor"):
            continue
        content = m.get("content") or ""
        if isinstance(content, list):
            content = "\n".join(c.get("text", "") for c in content if isinstance(c, dict))
        lines = content.split("\n")
        if not (MIN_LINES <= len(lines) <= MAX_LINES):
            continue
        # the assistant message that issued this call
        j = i - 1
        while j >= 0 and traj[j]["role"] != "assistant":
            j -= 1
        if j < 0:
            continue
        a = traj[j]
        tcs = [tc for tc in (a.get("tool_calls") or []) if tc.get("id") == m.get("tool_call_id")] or (a.get("tool_calls") or [])[:1]
        if not tcs:
            continue
        tool, cmd = call_text(tcs[0])
        if tool == "str_replace_editor" and not cmd.startswith("view"):
            continue
        # preceding thought (OpenHands logs a think call just before the action)
        prev = ""
        k = j - 1
        while k >= 0 and traj[k]["role"] != "assistant":
            k -= 1
        if k >= 0 and any(tc.get("function", {}).get("name") == "think" for tc in traj[k].get("tool_calls") or []):
            prev = assistant_text(traj[k])
        query = "\n".join(x for x in (prev[-800:], (a.get("content") or "")[-800:], cmd[:600]) if x.strip())
        fut, n = [], 0
        for f in traj[i + 1:]:
            if f["role"] == "assistant":
                fut.append(assistant_text(f)); n += 1
                if n >= K_FUTURE:
                    break
        future = "\n".join(fut)
        out.append({"id": f'{row["trajectory_id"]}:{i}', "repo": row["repo"], "tool": tool,
                    "resolved": row["resolved"], "query": query, "lines": lines,
                    "future": future[:6000]})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--row-groups", type=int, nargs="+", default=[0])
    ap.add_argument("--max-traj", type=int, default=0)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    fs = HfFileSystem()
    pf = pq.ParquetFile(fs.open(SRC, "rb", block_size=8 << 20))
    S, n_t = [], 0
    for g in a.row_groups:
        tab = pf.read_row_group(g, columns=["trajectory_id", "repo", "trajectory", "resolved"])
        for row in tab.to_pylist():
            n_t += 1
            S.extend(samples_from(row))
            if a.max_traj and n_t >= a.max_traj:
                break
        print(f"row group {g}: {n_t} trajectories, {len(S)} samples", file=sys.stderr)
    # boilerplate: a normalised line that occurs in >= 0.3% of samples (scaffold footers, separators)
    lc = Counter(n for s in S for n in {LINENO.sub("", l).strip() for l in s["lines"]})
    boiler = frozenset(n for n, c in lc.items() if c >= max(5, 0.003 * len(S)))
    with gzip.open(a.out, "wt") as fo:
        for s in S:
            s["silver"] = silver(s["lines"], s["query"], s["future"], s["repo"], boiler)
            fo.write(json.dumps(s) + "\n")
    print(json.dumps({"trajectories": n_t, "samples": len(S), "boilerplate_lines": len(boiler)}))


if __name__ == "__main__":
    main()
