#!/usr/bin/env python3
"""paper-watch: dedup ledger for @paper.bsky.social's daily "arXiv Upvote Trends Top 30",
plus extra candidates (sources.json) that the session triages by abstract.

  python3 paperwatch.py queue  SEEN.json QUEUE.json   # new + retry-eligible papers since last run
  python3 paperwatch.py record SEEN.json RESULTS.json # merge reviewed papers into the ledger

SEEN.json shape:
  {"last_run": ISO8601, "papers": {"<arxiv id>": {title, first_seen, best_rank, upvotes,
     reviewed, read: "full"|"abstract"|"none", practical, attempts, review}}}
A paper is queued when it is not in the ledger, or when its read is not "full",
practical is not NONE, and attempts < MAX_ATTEMPTS (one retry for a full-text read).
A Top 30 paper that was only triaged (stage "triage") is queued for a full review.

rxiv papers (AT Protocol records, rxiv.mino.mobi) join the queue directly, keyed by
the latest version's at-uri, without triage.
QUEUE.json also carries `candidates`: papers from Hugging Face Daily Papers, arXiv
topic queries and Semantic Scholar recommendations seeded by the ledger's best papers,
each with its abstract, that are in neither the queue nor the ledger. `sources`
gives each source's count, or None with an error when it failed.
"""
import json, re, sys, time, urllib.error, urllib.request, urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path
from datetime import datetime, timedelta, timezone

ACTOR = "paper.bsky.social"
API = "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed"
ITEM = re.compile(r"^\[(\d+)/(\d+)\]\s+(\d+)\s+Upvotes.*?arXiv:(\d{4}\.\d{4,5})", re.S)
MAX_ATTEMPTS = 2
MAX_PAGES = 12  # 100 posts/page, ~31 posts/day -> ~38 days max lookback


def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def fetch_since(since):
    cursor, out = None, []
    for _ in range(MAX_PAGES):
        q = {"actor": ACTOR, "limit": 100, "filter": "posts_no_replies"}
        if cursor:
            q["cursor"] = cursor
        req = urllib.request.Request(API + "?" + urllib.parse.urlencode(q),
                                     headers={"User-Agent": "paper-watch"})
        with urllib.request.urlopen(req, timeout=30) as r:
            d = json.load(r)
        feed = d.get("feed", [])
        for f in feed:
            p = f["post"]
            rec = p["record"]
            created = datetime.fromisoformat(rec["createdAt"].replace("Z", "+00:00"))
            if created < since:
                return out
            out.append((created, rec, p["uri"]))
        cursor = d.get("cursor")
        if not cursor or not feed:
            break
    return out


ABS = re.compile(r"arxiv\.org/(?:abs|pdf|html)/(\d{4}\.\d{4,5})")


def parse(posts):
    """The daily summary post ("arXiv Upvote Trends Top 30") links every ranked paper
    in its facets; only some papers also get their own [n/30] post carrying title and
    upvotes. Summary facets are the source of the list, item posts enrich it."""
    papers = {}
    for created, rec, uri in posts:
        text = rec.get("text", "")
        post = "https://bsky.app/profile/%s/post/%s" % (ACTOR, uri.rsplit("/", 1)[-1])
        if text.startswith("arXiv Upvote Trends"):
            raw = text.encode()
            for f in rec.get("facets", []):
                for feat in f.get("features", []):
                    m = ABS.search(feat.get("uri", ""))
                    if not m:
                        continue
                    label = raw[f["index"]["byteStart"]:f["index"]["byteEnd"]].decode(errors="ignore")
                    rank = int(label.split("/")[0]) if label.split("/")[0].isdigit() else None
                    p = papers.setdefault(m[1], {"id": m[1], "title": "", "rank": rank,
                                                 "upvotes": 0, "posted": created.isoformat(), "post": post})
                    if rank and (p["rank"] is None or rank < p["rank"]):
                        p["rank"] = rank
            continue
        m = ITEM.match(text)
        if not m:
            continue
        rank, upvotes, aid = int(m[1]), int(m[3]), m[4]
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        title = lines[1].lstrip("\U0001F195").strip() if len(lines) > 1 else ""
        p = papers.setdefault(aid, {"id": aid, "title": "", "rank": rank, "upvotes": 0,
                                    "posted": created.isoformat(), "post": post})
        p["title"] = p["title"] or title
        p["upvotes"] = max(p["upvotes"], upvotes)
        p["rank"] = min(x for x in (p["rank"], rank) if x)
        p["post"] = post
    return papers


def get(url, data=None, timeout=60, tries=3):
    for i in range(tries):
        req = urllib.request.Request(url, data=data, headers={
            "User-Agent": "paper-watch", **({"Content-Type": "application/json"} if data else {})})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or i == tries - 1:
                raise
            time.sleep(10 * (i + 1))


def clip(text, n):
    text = " ".join((text or "").split())
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0] + " ..."


def hf_daily(since, cfg):
    out, day, today = [], since.date(), datetime.now(timezone.utc).date()
    while day <= today:
        for x in json.loads(get("https://huggingface.co/api/daily_papers?date=%s" % day)):
            p = x.get("paper", {})
            if re.fullmatch(r"\d{4}\.\d{4,5}", p.get("id", "")):
                out.append({"id": p["id"], "title": p.get("title", ""), "abstract": p.get("summary", ""),
                            "upvotes": p.get("upvotes", 0), "published": str(day)})
        day += timedelta(days=1)
    return sorted(out, key=lambda p: -p["upvotes"])[:cfg.get("max", 60)]


ATOM = {"a": "http://www.w3.org/2005/Atom"}


def arxiv_topics(since, cfg):
    cats = " OR ".join("cat:%s" % c for c in cfg["categories"])
    phrases = " OR ".join('abs:"%s"' % p for p in cfg["phrases"])
    q = urllib.parse.urlencode({"search_query": "(%s) AND (%s)" % (cats, phrases),
                                "sortBy": "submittedDate", "sortOrder": "descending", "max_results": 200})
    root = ET.fromstring(get("https://export.arxiv.org/api/query?" + q))
    out = []
    for e in root.findall("a:entry", ATOM):
        published = e.findtext("a:published", "", ATOM)
        if published[:10] < since.date().isoformat():
            break
        m = ABS.search(e.findtext("a:id", "", ATOM))
        if not m:
            continue
        text = (e.findtext("a:title", "", ATOM) + " " + e.findtext("a:summary", "", ATOM)).lower()
        hits = [p for p in cfg["phrases"] if p.lower() in text]
        out.append({"id": m[1], "title": " ".join(e.findtext("a:title", "", ATOM).split()),
                    "abstract": e.findtext("a:summary", "", ATOM), "published": published[:10],
                    "matched": hits})
    return out[:cfg["max"]]


def s2_recommendations(seen, cfg):
    best = [(v.get("reviewed", ""), k) for k, v in seen["papers"].items()
            if re.fullmatch(r"\d{4}\.\d{4,5}", k) and (v.get("practical") in ("HIGH", "MEDIUM") or v.get("signal"))]
    seeds = ["arXiv:" + k for _, k in sorted(best, reverse=True)[:cfg["seeds"]]]
    if not seeds:
        return []
    body = json.dumps({"positivePaperIds": seeds}).encode()
    d = json.loads(get("https://api.semanticscholar.org/recommendations/v1/papers"
                       "?fields=title,externalIds,publicationDate,abstract&limit=100", data=body))
    cutoff = (datetime.now(timezone.utc) - timedelta(days=cfg["max_age_days"])).date().isoformat()
    out = []
    for p in d.get("recommendedPapers", []):
        aid = (p.get("externalIds") or {}).get("ArXiv")
        if aid and (p.get("publicationDate") or "") >= cutoff:
            out.append({"id": aid, "title": p.get("title", ""), "abstract": p.get("abstract") or "",
                        "published": p.get("publicationDate")})
    return out[:cfg["max"]]


RELAY = "https://relay1.us-east.bsky.network/xrpc/"


def rxiv_papers(cfg):
    """Latest version of every rxiv paper on the network (papers as AT Protocol records,
    https://rxiv.mino.mobi/spec/). Keyed by the version's at-uri, so a new version is new."""
    out = {}
    repos = json.loads(get(RELAY + "com.atproto.sync.listReposByCollection?collection="
                           "com.minomobi.rxiv.paper&limit=1000"))["repos"]
    for r in repos:
        doc = json.loads(get("https://plc.directory/" + r["did"]))
        pds = next(x["serviceEndpoint"] for x in doc["service"] if x["id"] == "#atproto_pds")
        handle = next((a[5:] for a in doc.get("alsoKnownAs", []) if a.startswith("at://")), r["did"])
        recs = json.loads(get(pds + "/xrpc/com.atproto.repo.listRecords?" + urllib.parse.urlencode(
            {"repo": r["did"], "collection": "com.minomobi.rxiv.paper", "limit": 100})))["records"]
        for rec in recs:
            v, slug = rec["value"], rec["uri"].rsplit("/", 1)[-1]
            uri = (v.get("latest") or {}).get("uri")
            if not uri:
                continue
            n = uri.rsplit("-v", 1)[-1]
            url = "https://rxiv.mino.mobi/%s/%s/v%s/" % (handle, slug, n)
            record = pds + "/xrpc/com.atproto.repo.getRecord?" + urllib.parse.urlencode(
                {"repo": r["did"], "collection": "com.minomobi.rxiv.version", "rkey": uri.rsplit("/", 1)[-1]})
            out[uri] = {"id": uri, "title": v.get("title", ""), "rank": None, "upvotes": 0,
                        "source": "rxiv", "url": url, "record": record, "pds": pds, "did": r["did"],
                        "status": v.get("status"),
                        "authors": ["%s (%s)" % (a.get("name"), a.get("kind", "?")) for a in v.get("authors", [])],
                        "summary": clip(v.get("summary"), cfg.get("abstract_chars", 1000)),
                        "posted": v.get("updatedAt") or v.get("createdAt")}
    return out


def gather_candidates(seen, since, exclude, cfg_path):
    """Extra sources. A failing source is reported as None with its error, never as []."""
    cfg = load(cfg_path, {})
    # a fixed lookback, not the feed's since: arXiv lists papers a day or two after
    # submission and Daily Papers is empty on weekends
    since = min(since, datetime.now(timezone.utc) - timedelta(days=cfg.get("lookback_days", 4)))
    calls = {"hf_daily": lambda c: hf_daily(since, c), "arxiv": lambda c: arxiv_topics(since, c),
             "s2_recommendations": lambda c: s2_recommendations(seen, c)}
    cands, sources = {}, {}
    for name, fn in calls.items():
        c = cfg.get(name, {})
        if not c.get("enabled"):
            continue
        try:
            got = fn(c)
        except Exception as e:  # one source failing must not cost the others
            sources[name] = {"count": None, "error": "%s: %s" % (type(e).__name__, e)}
            continue
        sources[name] = {"count": len(got)}
        for p in got:
            if p["id"] in exclude or p["id"] in seen["papers"]:
                continue
            q = cands.setdefault(p["id"], {"id": p["id"], "title": p["title"], "sources": [],
                                           "published": p.get("published"),
                                           "abstract": clip(p.get("abstract"), cfg.get("abstract_chars", 1000))})
            q["sources"].append(name)
            for k in ("upvotes", "matched"):
                if p.get(k):
                    q[k] = p[k]
    return sorted(cands.values(), key=lambda p: (-len(p["sources"]), -p.get("upvotes", 0))), sources


def cmd_queue(seen_path, queue_path):
    seen = load(seen_path, {"last_run": None, "papers": {}})
    last = seen.get("last_run")
    # one-day overlap so a post landing during the previous run is not missed;
    # the ledger makes the overlap harmless
    since = (datetime.fromisoformat(last) - timedelta(days=1)) if last else \
        datetime.now(timezone.utc) - timedelta(days=2)
    found = parse(fetch_since(since))
    cfg = load(Path(seen_path).with_name("sources.json"), {})
    rx = {"count": 0}
    if cfg.get("rxiv", {}).get("enabled"):
        try:  # rxiv papers skip triage: every new paper or version gets a full review
            papers = rxiv_papers(cfg)
            rx = {"count": len(papers)}
            found.update(papers)
        except Exception as e:
            rx = {"count": None, "error": "%s: %s" % (type(e).__name__, e)}
    queue = []
    for aid, p in found.items():
        prev = seen["papers"].get(aid)
        if prev is None:
            queue.append({**p, "retry": False})
        elif prev.get("stage") == "triage":
            queue.append({**p, "retry": False, "triaged": prev})
        elif (prev.get("read") != "full" and prev.get("practical") not in ("NONE",)
              and prev.get("attempts", 1) < MAX_ATTEMPTS):
            queue.append({**p, "retry": True, "previous": prev})
    queue.sort(key=lambda p: (p["rank"] or 99, -(p.get("upvotes") or 0)))
    candidates, sources = gather_candidates(seen, since, set(found),
                                            Path(seen_path).with_name("sources.json"))
    if cfg.get("rxiv", {}).get("enabled"):
        sources["rxiv"] = rx
    with open(queue_path, "w") as f:
        json.dump({"generated": datetime.now(timezone.utc).isoformat(), "since": since.isoformat(),
                   "scanned": len(found), "queue": queue, "sources": sources,
                   "candidates": candidates}, f, indent=1, ensure_ascii=False)
    print("scanned %d papers since %s; queued %d (%d retries); %d candidates %s"
          % (len(found), since.isoformat(), len(queue), sum(q["retry"] for q in queue),
             len(candidates), json.dumps(sources)))


def cmd_record(seen_path, results_path):
    """RESULTS.json: list of {id, title, upvotes, rank, read, practical, signal, review} for this run.
    signal (optional): one sentence naming a finding that bears on his work regardless of the practical rating."""
    seen = load(seen_path, {"last_run": None, "papers": {}})
    results = load(results_path, [])
    today = datetime.now(timezone.utc).date().isoformat()
    for r in results:
        prev = seen["papers"].get(r["id"], {})
        if r.get("stage") == "triage":  # abstract triage only: kept so the candidate is not offered again
            seen["papers"][r["id"]] = {"title": r.get("title", ""), "first_seen": today,
                                       "sources": r.get("sources", []), "stage": "triage",
                                       "triage": r.get("triage"), "review": r.get("review", "")}
            continue
        seen["papers"][r["id"]] = {
            "title": r.get("title") or prev.get("title", ""),
            "first_seen": prev.get("first_seen", today),
            "best_rank": min(x for x in (r.get("rank"), prev.get("best_rank")) if x) if (r.get("rank") or prev.get("best_rank")) else None,
            "upvotes": max(r.get("upvotes") or 0, prev.get("upvotes") or 0),  # key may be present but null
            "reviewed": today,
            "read": r["read"],
            "practical": r["practical"],
            "attempts": prev.get("attempts", 0) + 1,
            "review": r["review"],
        }
        for k in ("signal", "sources"):
            if r.get(k):
                seen["papers"][r["id"]][k] = r[k]
    seen["last_run"] = datetime.now(timezone.utc).isoformat()
    with open(seen_path, "w") as f:
        json.dump(seen, f, indent=1, ensure_ascii=False, sort_keys=False)
        f.write("\n")
    print("recorded %d; ledger now %d papers" % (len(results), len(seen["papers"])))


if __name__ == "__main__":
    if len(sys.argv) != 4 or sys.argv[1] not in ("queue", "record"):
        sys.exit(__doc__)
    {"queue": cmd_queue, "record": cmd_record}[sys.argv[1]](sys.argv[2], sys.argv[3])
