"""Fetch the snippet text of the 55,314 corpus rows from Bluesky.

labels.json (already on R2) holds [author index, rkey] per row; this turns each into an
AT-URI, fetches the post with app.bsky.feed.getPosts (25 per call, six in flight), and
applies the SAME snippet rule the embeddings were computed from, so the text a reader sees
is the text the cosine scored. A deleted post gets an empty line. Checkpoints; resumes.
"""
import concurrent.futures as cf
import json, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

LABELS, OUT = sys.argv[1], Path(sys.argv[2])
API = "https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?"
UA = {"User-Agent": "muninn-experiments"}


def snippet(text):
    """web/embed.js's rule: whitespace runs to one space, first 200 code points,
    cut back to the last space when that leaves at least 120."""
    t = " ".join(text.split())
    if len(t) <= 200:
        return t
    cut = t[:200]
    sp = cut.rfind(" ")
    return cut[:sp] if sp >= 120 else cut


def post_text(post):
    rec = post.get("record") or {}
    parts = [rec.get("text", "")]
    emb = rec.get("embed") or {}
    imgs = emb.get("images") or (emb.get("media") or {}).get("images") or []
    parts += [i.get("alt", "") for i in imgs if i.get("alt")]
    return "\n".join(p for p in parts if p).strip()


def get(uris):
    url = API + urllib.parse.urlencode([("uris", u) for u in uris])
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r).get("posts", [])
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            code = getattr(e, "code", None)
            if code in (400,):
                return []
            time.sleep(1.5 * (attempt + 1))
    return []


lab = json.loads(Path(LABELS).read_text())
authors = lab["authors"]
rows = lab["rows"]
uris = [f"at://{authors[a][0]}/app.bsky.feed.post/{rk}" for a, rk in rows]
n = len(uris)
print(f"{n} rows", flush=True)

done = {}
ck = OUT.with_suffix(".ckpt.jsonl")
if ck.exists():
    for line in ck.open():
        d = json.loads(line)
        done[d["b"]] = d["t"]
    print(f"resumed {len(done)} batches", flush=True)

batches = [(i, uris[i:i + 25]) for i in range(0, n, 25)]
todo = [b for b in batches if b[0] not in done]
print(f"{len(todo)} batches to fetch", flush=True)

t0 = time.perf_counter()
with ck.open("a") as f, cf.ThreadPoolExecutor(max_workers=6) as ex:
    futs = {ex.submit(get, u): i for i, u in todo}
    for c, fut in enumerate(cf.as_completed(futs), 1):
        i = futs[fut]
        by_uri = {p["uri"]: snippet(post_text(p)) for p in fut.result()}
        texts = [by_uri.get(u, "") for u in uris[i:i + 25]]
        done[i] = texts
        f.write(json.dumps({"b": i, "t": texts}) + "\n")
        if c % 100 == 0:
            f.flush()
            print(f"  {c}/{len(todo)}  {time.perf_counter()-t0:.0f}s", flush=True)

out = []
for i, _ in batches:
    out.extend(done.get(i, [""] * len(uris[i:i + 25])))
assert len(out) == n, (len(out), n)
missing = sum(1 for t in out if not t)
OUT.write_text("\n".join(out) + "\n")
print(json.dumps({"rows": n, "missing": missing, "bytes": OUT.stat().st_size,
                  "seconds": time.perf_counter() - t0}, indent=1))
