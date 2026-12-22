"""Haiku 5.5 on three checks that skills in claude-skills had only measured on Haiku 4.5.

    python3 run.py labels|images|drafts     # each appends to runs.jsonl
"""
import base64
import json
import subprocess
import sys
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "haiku55-gaps"))
from calls import CWD, SYSTEM, _argv, _env, call, ran_as

from screens import screens

MODEL = "claude-haiku-5-5"
SKILLS = Path("/home/user/claude-skills")
HC = HERE.parent / "hypothetical-classification"

NOVELTY = """Your task is to create a novel, never-seen-before furniture, home goods, or
hardware product classification that best fits each search query below.

Product classifications might look like:

Coffee Tables
Throw Pillows
Dressers & Chests
Food Storage & Canisters
Stackable Chairs
Kids Beds

Output one line per item, in the same order, formatted exactly as:
<n>. <classification>

ITEMS:
{numbered}"""

DRAFT = """Write a blog post titled "Why we removed our cache" for backend engineers. The premise: we put a Redis read-through cache in front of Postgres and removed it after four months because p99 latency got worse. Invent your own numbers. 600 to 900 words of Markdown. Reply with the post only."""


def constant(path: Path, name: str) -> str:
    """The value of a module-level string constant, without importing the module."""
    import ast
    for node in ast.parse(path.read_text()).body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", None) == name:
            return ast.literal_eval(node.value)
    raise KeyError(name)


def call_image(png: Path, prompt: str, effort: str) -> dict:
    CWD.mkdir(exist_ok=True)
    sid = str(uuid.uuid4())
    b64 = base64.standard_b64encode(png.read_bytes()).decode()
    msg = {"type": "user", "message": {"role": "user", "content": [
        {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": b64}},
        {"type": "text", "text": prompt}]}}
    r = subprocess.run(_argv(MODEL, effort, SYSTEM, sid, "--input-format", "stream-json", "--output-format",
                             "stream-json", "--verbose"),
                       input=json.dumps(msg) + "\n", capture_output=True, text=True, env=_env(), cwd=CWD,
                       timeout=600, check=False)
    d = [json.loads(x) for x in r.stdout.splitlines() if '"type":"result"' in x][-1]
    return {"reply": d.get("result"), "error": d.get("is_error"), "usd": d.get("total_cost_usd"),
            "api_ms": d.get("duration_api_ms"), "out_tokens": (d.get("usage") or {}).get("output_tokens"),
            "ran_as": ran_as(sid)}


def jobs(which: str) -> list:
    if which == "labels":
        numbered = "\n".join(f"{i + 1}. {q}" for i, q in enumerate(json.loads((HC / "h40.json").read_text())["q"]))
        prompts = {"novelty": NOVELTY, "register": constant(HC / "register_prompt.py", "REGISTER")}
        return [({"check": which, "arm": a, "rep": n}, lambda p=p: call(MODEL, "medium", p.format(numbered=numbered)))
                for a, p in prompts.items() for n in range(5)]
    if which == "images":
        prompts = {"bsky": constant(SKILLS / "browsing-bluesky/scripts/image_transcribe.py", "_TRANSCRIBE_PROMPT"),
                   "page": constant(SKILLS / "transcribing-images/scripts/transcribe_pages.py", "_PAGE_PROMPT")}
        return [({"check": which, "arm": a, "screen": s, "rep": n}, lambda p=p, f=f: call_image(f, p, "medium"))
                for a, p in prompts.items() for s, (f, _) in screens().items() for n in range(2)]
    return [({"check": which, "arm": "cache-post", "rep": n}, lambda: call(MODEL, "medium", DRAFT)) for n in range(6)]


def main(which: str) -> None:
    def one(job):
        t = time.time()
        return {**job[0], **job[1](), "wall_s": round(time.time() - t, 1)}
    with ThreadPoolExecutor(6) as ex:
        rows = list(ex.map(one, jobs(which)))
    with open(HERE / "runs.jsonl", "a") as f:
        f.writelines(json.dumps(r) + "\n" for r in rows)
    bad = [r for r in rows if r["error"] or r["ran_as"] != [[MODEL, "medium"]]]
    print(which, len(rows), "calls", f"${sum(r['usd'] or 0 for r in rows):.4f}", "bad:", bad[:2])


if __name__ == "__main__":
    main(sys.argv[1])
