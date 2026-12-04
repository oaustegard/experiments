"""Collect English Bluesky posts for Sky Labeler's starter spikes.

    python3 -I run/collect.py [--firehose 700] [--per-feed 40]

Two sources. A sample of the live firehose (Jetstream), taking about one post in ten over a few minutes,
gives the mix a feed actually shows. Topical feeds (science, news, business, sports, tech, AI and others)
add posts on subjects the firehose sample is thin on, so each Topic option has examples to learn from.
Every post is hydrated with app.bsky.feed.getPosts and turned into the text the extension's model reads,
by the same rules as `stateOf` in sky-labeler/core.js. Posts from accounts that ask Bluesky to hide them
from logged-out visitors (`!no-unauthenticated`) are left out, as are posts with fewer than 20 characters
of text. Writes data/posts.jsonl: {id (at:// URI), source, state}.
"""
import argparse
import asyncio
import json
import random
import time
import urllib.parse
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
API = "https://public.api.bsky.app/xrpc/"
JETSTREAM = "wss://jetstream2.us-east.bsky.network/subscribe?wantedCollections=app.bsky.feed.post"
FEEDS = {
    "discover": "at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot",
    "science": "at://did:plc:jfhpnnst6flqway4eaeqzj2a/app.bsky.feed.generator/for-science",
    "news": "at://did:plc:kkf4naxqmweop7dv4l2iqqf5/app.bsky.feed.generator/verified-news",
    "econ": "at://did:plc:yw3qqfa7hrhmwbc6wyrq5u7f/app.bsky.feed.generator/aaabqfmu2zuck",
    "business": "at://did:plc:cndfx4udwgvpjaakvxvh7wm5/app.bsky.feed.generator/flipboard-biz",
    "tech": "at://did:plc:cndfx4udwgvpjaakvxvh7wm5/app.bsky.feed.generator/flipboard-tech",
    "critical-ai": "at://did:plc:rwvx7nvhwavvyi75m43lup6z/app.bsky.feed.generator/criticalai",
    "ai-education": "at://did:plc:pokytxpl22nlcuoqojglmdif/app.bsky.feed.generator/aaac6ql5ewoqu",
    "sports": "at://did:plc:lcn5zsz2e7kjwoe4ldf3chr5/app.bsky.feed.generator/aaanstr6k5dvo",
    "f1": "at://did:plc:gkvpokm7ec5j5yxls6xk4e3z/app.bsky.feed.generator/formula-one",
    "uk-politics": "at://did:plc:mziptt6o2ngf4scj7jiwacde/app.bsky.feed.generator/UKPolitics",
    "film": "at://did:plc:2hwwem55ce6djnk6bn62cstr/app.bsky.feed.generator/aaaotdzmoni2q",
    "books": "at://did:plc:geoqe3qls5mwezckxxsewys2/app.bsky.feed.generator/aaabrbjcg4hmk",
    "cooking": "at://did:plc:geoqe3qls5mwezckxxsewys2/app.bsky.feed.generator/aaai43yetqshu",
    "shitposters": "at://did:plc:q6gjnaw2blty4crticxkmujt/app.bsky.feed.generator/cl-tqsp",
    "overheard": "at://did:plc:vjyot2w7zeomrslomwpfxirl/app.bsky.feed.generator/aaajjrj657mnm",
    "bsky-team": "at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/bsky-team",
}


def xrpc(method, **params):
    q = urllib.parse.urlencode([(k, x) for k, v in params.items() for x in ([v] if not isinstance(v, list) else v)])
    for attempt in range(4):
        try:
            with urllib.request.urlopen(API + method + "?" + q, timeout=30) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001 - retried with backoff, then raised
            if attempt == 3:
                raise
            print(f"{method}: {e}; retrying", flush=True)
            time.sleep(2 ** attempt)


def state_of(post):
    """sky-labeler/core.js stateOf, line for line."""
    r, e = post.get("record") or {}, post.get("embed")
    s = (r.get("text") or "").strip()
    rwm = (e or {}).get("$type") == "app.bsky.embed.recordWithMedia#view"
    media = e.get("media") if rwm else e
    media = media or {}
    for im in media.get("images") or []:
        s += f"\n[image{': ' + im['alt'] if im.get('alt') else ''}]"
    if media.get("$type") == "app.bsky.embed.video#view":
        s += f"\n[video{': ' + media['alt'] if media.get('alt') else ''}]"
    ext = media.get("external")
    if ext:
        s += f"\n[link: {ext.get('title') or ext.get('uri')}{' - ' + ext['description'] if ext.get('description') else ''}]"
    q = (e.get("record") or {}).get("record") if rwm else e.get("record") if (e or {}).get("$type") == "app.bsky.embed.record#view" else None
    if q and (q.get("value") or {}).get("text"):
        s += f"\n[quoting @{(q.get('author') or {}).get('handle') or 'someone'}: {q['value']['text']}]"
    return s.strip()[:1500]


def hidden(post):
    return any(l.get("val") == "!no-unauthenticated" for l in (post.get("author") or {}).get("labels") or [])


def english(post):
    return "en" in ((post.get("record") or {}).get("langs") or [])


async def firehose_uris(n, keep=0.1, seed=0):
    import websockets
    rng, out = random.Random(seed), []
    async with websockets.connect(JETSTREAM, max_size=2 ** 22) as ws:
        while len(out) < n:
            ev = json.loads(await ws.recv())
            c = ev.get("commit") or {}
            rec = c.get("record") or {}
            if c.get("operation") != "create" or "en" not in (rec.get("langs") or []) or len(rec.get("text", "")) < 20:
                continue
            if rng.random() < keep:
                out.append(f"at://{ev['did']}/app.bsky.feed.post/{c['rkey']}")
                if len(out) % 100 == 0:
                    print(f"firehose: {len(out)}", flush=True)
    return out


def hydrate(uris):
    posts = []
    for i in range(0, len(uris), 25):
        posts += xrpc("app.bsky.feed.getPosts", uris=uris[i: i + 25]).get("posts", [])
    return posts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--firehose", type=int, default=700)
    ap.add_argument("--per-feed", type=int, default=40)
    a = ap.parse_args()
    rows, seen = [], set()

    def add(post, source):
        if post["uri"] in seen or hidden(post) or not english(post):
            return
        st = state_of(post)
        if len((post.get("record") or {}).get("text", "").strip()) < 20 and len(st) < 40:
            return
        seen.add(post["uri"])
        rows.append({"id": post["uri"], "source": source, "state": st})

    uris = asyncio.run(firehose_uris(a.firehose))
    time.sleep(10)   # give the AppView a moment to index the newest posts
    for p in hydrate(uris):
        add(p, "firehose")
    print(f"firehose: {len(rows)} kept of {len(uris)}", flush=True)
    for name, feed in FEEDS.items():
        n0, cursor, got = len(rows), None, 0
        for _page in range(10):   # a feed of mostly non-English or hidden posts would page forever
            if got >= a.per_feed:
                break
            try:
                r = xrpc("app.bsky.feed.getFeed", feed=feed, limit=50, **({"cursor": cursor} if cursor else {}))
            except Exception as e:  # noqa: BLE001 - a feed that fails is skipped
                print(f"{name}: {e}", flush=True)
                break
            for it in r.get("feed", []):
                if got >= a.per_feed:
                    break
                k = len(rows)
                add(it["post"], name)
                got += len(rows) > k
            cursor = r.get("cursor")
            if not cursor or not r.get("feed"):
                break
        print(f"{name}: {len(rows) - n0}", flush=True)
    DATA.mkdir(exist_ok=True)
    with open(DATA / "posts.jsonl", "w") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")
    print(f"{len(rows)} posts -> data/posts.jsonl")


if __name__ == "__main__":
    main()
