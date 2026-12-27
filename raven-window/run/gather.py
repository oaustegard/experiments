"""Turns Muninn's private memory store into counts that can be published.

    python3 run/gather.py MEMORIES.json OUT.json

MEMORIES.json (the rows of the store) never leaves the machine it was read on. OUT.json has, for each pane: a topic, how many
memories it stands for, in which months they were made, and how many other memories cite them. For the replaced
and the private ones it has only the number per month. It has no text, no tag, no id and no name. Memories on private matters are left out before
anything is counted.
"""
import collections, json, re, sys
import numpy as np
from sklearn.cluster import KMeans
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

PRIVATE = re.compile(r"confidential|career|resume|\bcv\b|employer|job[-_ ]?(search|hunt|interview)|recruit|salary|biograph|childhood|famil(y|ies)|father|mother|parents?\b|\bwife\b|husband|spouse|daughter|\bson\b|sister|brother|health|medical|medication|doctor|diagnos|therap|financ|mortgage|\btax(es)?\b|insurance|passport|password|credential|secret|address|birthday", re.I)
# topic name -> tags or words that mark a memory as a clear example of it; the rest go to the topic they read most like
TOPICS = {
    "Corrections and voice": r"correction|preference|voice|steering|prose|declauding|writer-brief|anti-pattern",
    "Memory and boot": r"memory-architecture|agent-memory|remembering|boot|consolidation|recall|memory-audit|turso|bytte",
    "Tools and plumbing": r"muninn-mcp|cloudflare|worker|proxy|github|mcp|modal|colab|kaggle|gpu-bridge|r2|deploy",
    "Agents and delegation": r"delegation|subagent|agent-routing|swarm|orchestrat|effort|pi-lanes|codex|dispatching",
    "Small models": r"ettin|onnx|moe|kv-cache|mlx|lora|distill|decision-model|jev|inkling|llama|small-model",
    "WebGPU and graphics": r"webgpu|wgsl|webgl|shader|three|canvas|animation|raven|generative-art|video|image",
    "Compressing embeddings": r"remex|quantization|matryoshka|codec|bit-depth|rotation",
    "Search and retrieval": r"remax|bm25|rag|retrieval|rerank|splade|embedding|semantic-search|site-search",
    "Papers": r"paper|arxiv",
    "Skills": r"claude-skills|^skill|skill-|tree-sitting|exploring-codebases",
    "Blog and websites": r"blog|muninn-site|austegard\.com|seo|published",
    "Bluesky": r"bluesky|bsky|atproto",
    "World news": r"zeitgeist|current-events|iran|ukraine|election",
    "Free reading": r"^fly$|fly-finding|climate|energy|tipping|philosophy|norway|democracy|fertility|history|science|courts|acoustics|music",
    "Cycling": r"cycling|strava|bike|ride",
    "Maps and cities": r"bergen|ann-arbor|moco|map|terrain|gis|osm|deepzoom",
    "Mathematics": r"eml|llm-as-computer|proof|theorem|math|symbolic",
    "AI companies": r"anthropic|openai|google|industry|model-release|pricing",
    "Upkeep and night shifts": r"session-log|sleep|routine|inbox-review|audited|compaction|backup|perch-time",
    "Work that went well": r"satisfaction|well-done|shipped",
}

def words(x):
    if isinstance(x, list): return [str(t) for t in x]
    try: y = json.loads(x) if x else []
    except ValueError: y = re.findall(r"[\w\-./]+", str(x))                # a few old rows store [a, b] without quotes
    return [str(t) for t in y] if isinstance(y, list) else []

def groups(E, i, size, least=4, most=15):
    """Splits the memories i into groups that read alike, about size each. Small groups join the nearest one, large ones are cut."""
    todo, done = [i], []
    while todo:
        j = todo.pop()
        if len(j) <= most: done.append(j); continue
        km = KMeans(max(2, round(len(j) / size)) if len(j) > 4 * size else 2, n_init=2, random_state=2).fit(E[j]); parts = [j[km.labels_ == c] for c in range(km.n_clusters)]; parts = [q for q in parts if len(q)]
        if len(parts) == 1: parts = [j[:len(j) // 2], j[len(j) // 2:]]
        todo += parts
    while len(done) > 1 and min(map(len, done)) < least:
        a = min(range(len(done)), key=lambda q: len(done[q])); small = done.pop(a); C = np.array([E[q].mean(0) for q in done]); near = C @ E[small].mean(0) - .02 * np.array([len(q) for q in done]); b = int(near.argmax()); done[b] = np.r_[done[b], small]
    return done

def main(src, out, per_pane=8.2):
    rows = json.load(open(src)); names = list(TOPICS)
    for r in rows: r["tags"] = words(r["tags"]); r["refs"] = words(r["refs"])
    public = [r for r in rows if not PRIVATE.search(" ".join(r["tags"])) and not PRIVATE.search(r["summary"][:400])]
    live = [r for r in public if not r["deleted_at"] and str(r["is_superseded"]) != "1"]; gone = [r for r in public if r["deleted_at"] or str(r["is_superseded"]) == "1"]
    cited = collections.Counter(i[:8] for r in rows for i in r["refs"])
    text = lambda r: r["summary"][:1500] + " " + " ".join(r["tags"] * 3)
    v = TfidfVectorizer(sublinear_tf=True, min_df=4, max_df=.2, stop_words="english", token_pattern=r"[a-zA-Z][a-zA-Z_\-]{2,}"); X = v.fit_transform(map(text, live))
    svd = TruncatedSVD(120, random_state=1); E = normalize(svd.fit_transform(X))
    hits = np.array([[sum(bool(re.search(p, t)) for t in r["tags"]) for p in TOPICS.values()] for r in live]); one = (hits > 0).sum(1) == 1
    C = normalize(np.array([E[one & (hits[:, k] > 0)].mean(0) for k in range(len(names))])); score = E @ C.T + .22 * (hits > 0) / np.maximum(1, (hits > 0).sum(1))[:, None]
    topic = score.argmax(1); panes = []; months = sorted({r["created_at"][:7] for r in rows})
    centre = []; count = lambda rs: [sum(r["created_at"][:7] == m for r in rs) for m in months]
    for k, name in enumerate(names):
        for j in groups(E, np.where(topic == k)[0], per_pane):
            m = collections.Counter(live[q]["created_at"][:7] for q in j)
            panes.append({"t": k, "n": len(j), "m": [m.get(x, 0) for x in months], "c": sum(cited[live[q]["id"][:8]] for q in j)}); centre.append(E[j].mean(0))
    Z = normalize(np.array(centre))
    near = Z @ Z.T; T = np.array([p["t"] for p in panes]); sim = [[round(float(near[np.ix_(T == a, T == b)].mean()), 4) for b in range(len(names))] for a in range(len(names))]
    # where a pane sits inside its topic: its two main directions there
    for k in range(len(names)):
        q = np.where(T == k)[0]; Y = Z[q] - Z[q].mean(0); U, S, _ = np.linalg.svd(Y, full_matrices=False)
        for a, i in enumerate(q): panes[i]["xy"] = [round(float(U[a, 0]), 3), round(float(U[a, 1]), 3)]
    away = [r for r in rows if PRIVATE.search(" ".join(r["tags"])) or PRIVATE.search(r["summary"][:400])]
    json.dump({"topics": names, "months": months, "similar": sim, "panes": panes, "living": len(live), "replaced": count(gone), "private": count(away)}, open(out, "w"), separators=(",", ":"))
    print(len(rows), "rows;", len(live), "living,", len(gone), "replaced,", len(rows) - len(public), "private and left out;", len(panes), "panes")
    for k, name in enumerate(names): print(f"{(topic == k).sum():5d} {sum(p['t'] == k for p in panes):4d}  {name}")
    return live, topic, names

if __name__ == "__main__": main(*sys.argv[1:3])
