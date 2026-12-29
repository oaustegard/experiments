"""What the corpus's most isolated rows have in common.

The rows whose tenth-nearest neighbour is furthest away read, by eye, as image descriptions
rather than posts. The harvest rule concatenates a post's text with its images' alt text, so
that is checkable: re-fetch the loneliest rows and the same number of random ones, and
measure what share of each snippet came from alt text.
"""
import argparse, json, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path
import numpy as np

API = "https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?"
UA = {"User-Agent": "muninn-experiments"}


def fetch(uris):
    url = API + urllib.parse.urlencode([("uris", u) for u in uris])
    for _ in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r).get("posts", [])
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError):
            time.sleep(1.5)
    return []


def parts(post):
    rec = post.get("record") or {}
    emb = rec.get("embed") or {}
    imgs = emb.get("images") or (emb.get("media") or {}).get("images") or []
    return rec.get("text", "").strip(), " ".join(i.get("alt", "") for i in imgs if i.get("alt")).strip()


def measure(rows, uris, tag):
    alt_share, alt_any, n = [], 0, 0
    for s in range(0, len(rows), 25):
        for p in fetch([uris[r] for r in rows[s:s + 25]]):
            body, alt = parts(p)
            if not body and not alt:
                continue
            n += 1
            alt_any += bool(alt)
            alt_share.append(len(alt) / max(1, len(body) + len(alt)))
    a = np.array(alt_share) if alt_share else np.zeros(1)
    return {"arm": tag, "fetched": n, "has_alt_text": alt_any,
            "has_alt_text_fraction": alt_any / max(1, n),
            "mean_alt_share_of_text": float(a.mean()),
            "median_alt_share_of_text": float(np.median(a)),
            "mostly_alt_text": int((a > 0.5).sum()),
            "mostly_alt_text_fraction": float((a > 0.5).mean())}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graph", required=True)
    ap.add_argument("--labels", required=True)
    ap.add_argument("--count", type=int, default=200)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    g = np.load(a.graph)
    far = g["score"][:, -1]
    lab = json.loads(Path(a.labels).read_text())
    uris = [f"at://{lab['authors'][i][0]}/app.bsky.feed.post/{rk}" for i, rk in lab["rows"]]
    order = np.argsort(far)
    rng = np.random.default_rng(a.seed)
    rec = {
        "n": len(uris), "count": a.count,
        "tenth_neighbour_cosine": {
            "min": float(far.min()), "mean": float(far.mean()),
            **{f"p{p}": float(np.percentile(far, p)) for p in (1, 5, 25, 50, 75, 95, 99)},
        },
        "arms": {},
    }
    for tag, rows in (("loneliest", order[: a.count]),
                      ("random", rng.choice(len(uris), a.count, replace=False)),
                      ("least_lonely", order[-a.count:])):
        r = measure([int(x) for x in rows], uris, tag)
        rec["arms"][tag] = r
        print(json.dumps(r), flush=True)
    rec["loneliest_rows"] = [int(x) for x in order[:60]]
    Path(a.out).write_text(json.dumps(rec, indent=1) + "\n")


if __name__ == "__main__":
    main()
