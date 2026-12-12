"""The agent source: Claude Haiku reads the corpus's mined terms, each with one sentence it occurs in, and writes aliases.

    python3 agent_aliases.py <msd|scifact|nfcorpus> [max terms, default 3000]

Calls `claude -p --model haiku` with no tools, four at a time, 150 terms a call. Raw replies go to agent/raw/<set>/ (named by a hash of prompt and batch),
token counts and cost to agent/log_<set>.json, the overlay to overlays/<set>/agent.json. No query is read.
"""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from lib import HERE, Matcher, key, load_overlay, load_set, load_shimmer, save_overlay

BATCH = 150
PROMPT = (HERE / "agent" / "PROMPT.md").read_text()
SYSTEM = "You write JSON lines and nothing else: no prose, no code fence."
SENT = re.compile(r"(?<=[.!?])\s+")


def cache_name(body):
    """A reply's cache file, named by the prompt and the batch it answers."""
    return f"{hashlib.sha1((PROMPT + body).encode()).hexdigest()[:16]}.jsonl"


def snippets(docs, concepts, vocab):
    """One sentence per concept: the first that contains it, cut to 160 characters around the match."""
    m = Matcher(concepts, vocab); out = {}
    for text in docs:
        if len(out) == len(concepts):
            break
        for sent in SENT.split(text):
            for s, e, cid in m.spans(sent):
                if cid not in out:
                    a = max(0, s - 70); out[cid] = ("…" if a else "") + sent[a:e + 70].strip()
    return out


def ask(prompt):
    with tempfile.TemporaryDirectory() as d:
        r = subprocess.run(["claude", "-p", "--model", "haiku", "--tools", "", "--strict-mcp-config", "--setting-sources", "",
                            "--system-prompt", SYSTEM, "--output-format", "json"], input=prompt, capture_output=True, text=True, cwd=d, timeout=600, check=False)
    j = json.loads(r.stdout)
    return j["result"], j.get("usage", {}), j.get("total_cost_usd", 0.0)


def parse(text):
    rows = []
    for line in text.splitlines():
        line = line.strip().strip("`")
        if line.startswith("{"):
            try:
                o = json.loads(line)
                if isinstance(o.get("term"), str) and isinstance(o.get("aliases"), list):
                    rows.append({"term": o["term"], "aliases": [a for a in o["aliases"] if isinstance(a, str)]})
            except json.JSONDecodeError:
                pass
    return rows


def groups(rows, max_size=8):
    """Union each term with its aliases; a group never grows past max_size keys. Aliases under 3 characters need a capital or a digit."""
    parent, members, shape = {}, {}, {}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    for r in rows:
        names = [r["term"]] + [a for a in r["aliases"] if len(key(a)) >= 3 or any(c.isupper() or c.isdigit() for c in a)]
        for s in names:
            k = key(s)
            if k and k not in parent:
                parent[k] = k; members[k] = {k}
            if k:
                shape.setdefault(k, Counter())[s] += 1
        root = key(r["term"])
        for s in names[1:]:
            ra, rb = find(root), find(key(s))
            if key(s) and ra != rb and len(members[ra]) + len(members[rb]) <= max_size:
                parent[rb] = ra; members[ra] |= members.pop(rb)
    return [[shape[k].most_common(1)[0][0] for k in sorted(ms, key=len)] for ms in members.values() if len(ms) > 1]


def main(name, cap):
    ds = load_set(name); terms = load_overlay(name, "terms"); concepts = terms["concepts"][:cap]
    snip = snippets(ds["docs"], concepts, load_shimmer().tokenizer.get_vocab())
    batches = [list(range(a, min(a + BATCH, len(concepts)))) for a in range(0, len(concepts), BATCH)]
    raw = HERE / "agent" / "raw" / name; raw.mkdir(parents=True, exist_ok=True)

    def one(b):
        body = "\n".join(f"{concepts[i][0]}\t{snip.get(i, '')}" for i in batches[b])
        f = raw / cache_name(body)
        if f.exists():
            return parse(f.read_text()), {}, 0.0
        text, usage, cost = ask(PROMPT + "\n\n" + body)
        f.write_text(text)
        return parse(text), usage, cost
    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(one, range(len(batches))))
    rows = [r for rs, _, _ in res for r in rs]
    log = {"set": name, "terms": len(concepts), "calls": len(batches), "rows": len(rows), "cost_usd": round(sum(c for _, _, c in res), 4),
           "input_tokens": sum(u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0) + u.get("cache_read_input_tokens", 0) for _, u, _ in res),
           "output_tokens": sum(u.get("output_tokens", 0) for _, u, _ in res)}
    (HERE / "agent" / f"log_{name}.json").write_text(json.dumps(log, indent=1)); print(log, flush=True)
    save_overlay(name, "agent", {"concepts": groups(rows), "edges": []})


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 3000)
