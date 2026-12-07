"""Fetch the memories refs fixture's texts and `refs` links from the live store into data/memories/ (never printed).

Same pinned ids as sparseup-tag-probe/fixture.json; text hash drift against the pinned sha256 is counted.
Relevance pairs: (query memory, cited memory) for each `refs` entry of a fixture memory that is itself in the
fixture, as sparseup-tag-probe/retrieval.py describes (its own links.json is not committed). Writes
data/memories/texts.json and links.json. These files hold private memory text: do not commit them.
"""
import hashlib
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, "/mnt/skills/user/remembering")
from scripts import memory

FX = json.load(open("/home/user/experiments/sparseup-tag-probe/fixture.json"))
OUT = Path(__file__).resolve().parent / "data" / "memories"
ids = [m["id"] for m in FX["memories"]]
want = {m["id"]: m["sha256"] for m in FX["memories"]}
texts, refs, ts = {}, {}, {}
for i in range(0, len(ids), 200):
    chunk = ids[i:i + 200]
    q = ",".join("?" * len(chunk))
    for r in memory._exec(f"SELECT id, summary, refs, created_at FROM memories WHERE id IN ({q})", chunk):
        texts[r["id"]] = r["summary"] or ""
        refs[r["id"]] = r["refs"]
        ts[r["id"]] = r["created_at"]
missing = [m for m in ids if m not in texts]
drift = [m for m in ids if m in texts and hashlib.sha256(texts[m].encode("utf-8")).hexdigest() != want[m]]
idset = set(ids)


def cited(x):
    """Ids named by one refs entry: a string id, {"id", "rel"}, or {"_type", "items": [...]}."""
    if isinstance(x, str):
        return [x]
    if isinstance(x, list):
        return [t for y in x for t in cited(y)]
    if isinstance(x, dict):
        return [t for k in ("id", "items") if k in x for t in cited(x[k])]
    return []


pairs = []
for m in ids:
    r = refs.get(m)
    if isinstance(r, str):
        try:
            r = json.loads(r)
        except Exception:
            r = []
    for t in dict.fromkeys(cited(r or [])):
        if t in idset and t != m:
            pairs.append([m, t])
OUT.mkdir(parents=True, exist_ok=True)
(OUT / "texts.json").write_text(json.dumps({"ids": ids, "texts": [texts.get(m, "") for m in ids], "missing": missing, "drift": drift}))
(OUT / "links.json").write_text(json.dumps({"pairs": pairs, "t": ts}))
print(f"fetched {len(texts)}/{len(ids)}; missing {len(missing)}; hash drift {len(drift)}; pairs {len(pairs)}; queries {len({p[0] for p in pairs})}")
