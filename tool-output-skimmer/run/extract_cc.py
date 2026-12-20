"""Out-of-domain samples from zai-org/CC-Bench-trajectories (MIT): real Claude Code sessions by five models.

    python3 run/extract_cc.py --out data/ccbench.jsonl.gz [--max 400]
One sample per tool_result of 20-400 lines (same schema as extract.py; silver is all zeros: not used).
"""
import argparse, gzip, json, random
import pyarrow.parquet as pq
from huggingface_hub import HfFileSystem

K_FUTURE = 4


def text_of(content):
    if isinstance(content, str):
        return content
    out = []
    for b in content or []:
        if b.get("type") == "text":
            out.append(b.get("text", ""))
        elif b.get("type") == "tool_use":
            inp = b.get("input", {})
            out.append(f"{b.get('name')}: " + (inp.get("command") or json.dumps(inp)[:600]))
        elif b.get("type") == "tool_result":
            pass
    return "\n".join(out)


def result_text(b):
    c = b.get("content")
    if isinstance(c, list):
        return "\n".join(x.get("text", "") for x in c if isinstance(x, dict))
    return c or ""


ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--max", type=int, default=0)
a = ap.parse_args()
fs = HfFileSystem()
rows = pq.ParquetFile(fs.open("datasets/zai-org/CC-Bench-trajectories/train.parquet", "rb")).read().to_pylist()
out = []
for r in rows:
    try:
        ev = json.loads(r["trajectory"])
    except json.JSONDecodeError:
        continue
    msgs = [e for e in ev if e.get("message")]
    for i, e in enumerate(msgs):
        c = e["message"].get("content")
        if e["message"].get("role") != "user" or not isinstance(c, list):
            continue
        for b in c:
            if b.get("type") != "tool_result":
                continue
            text = result_text(b); lines = text.split("\n")
            if not (20 <= len(lines) <= 400):
                continue
            q = ""
            for j in range(i - 1, -1, -1):
                if msgs[j]["message"].get("role") == "assistant":
                    for bb in msgs[j]["message"]["content"] if isinstance(msgs[j]["message"]["content"], list) else []:
                        if bb.get("type") == "tool_use" and bb.get("id") == b.get("tool_use_id"):
                            q = text_of(msgs[j]["message"]["content"])[-1400:]
                    break
            if not q:
                continue
            fut = [text_of(m["message"]["content"]) for m in msgs[i + 1:] if m["message"].get("role") == "assistant"][:K_FUTURE]
            out.append({"id": f'cc{r["id"]}:{i}', "repo": f'cc-task-{r["task_id"]}', "tool": "claude-code", "resolved": None,
                        "query": q, "lines": lines, "silver": [0] * len(lines), "future": "\n".join(fut)[:6000],
                        "model": r["model_name"], "category": r["task_category"]})
random.Random(0).shuffle(out)
if a.max:
    out = out[:a.max]
with gzip.open(a.out, "wt") as f:
    for s in out:
        f.write(json.dumps(s) + "\n")
import collections
print(len(out), "samples;", collections.Counter(s["model"] for s in out).most_common(), "tasks:", len({s["repo"] for s in out}))
print("median lines", sorted(len(s["lines"]) for s in out)[len(out) // 2])
