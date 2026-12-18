"""How should Muninn's recall() rank its FTS5 matches, and would shimmer help? Known-item search on memory notes.

    python3 -I recall-ranking/run.py          (writes recall-ranking/results/results.json)

recall() (remembering/scripts/turso.py `_fts5_search`, ported verbatim to muninn-mcp src/turso.ts `compositeExpr`)
ranks FTS5 matches by bm25 x (1 + priority*0.3) x 1/(1 + age_days*0.01) x (1 + confidence*0.15). Each query here
targets one memory, written by Claude Haiku from that memory's first 1,500 characters: a "free" query (3-8 words, may
share words) and a "reworded" one (no content word of the memory). Metrics: hit@1/5/10 and MRR@10 (0 below rank 10)
over the whole corpus; ties go to the target, the same for every arm. Paired bootstrap 95% CIs, 1,000 resamples.

Two query sets, each against its own corpus:
  fixture  the 3,457 pinned memories of sparseup-tag-probe/fixture.json (texts from shimmer/eval/fetch_memories.py,
           sha256 drift 0); 160 targets sampled with seed 0 among those of 150-5,000 characters
  live     every active memory (deleted_at NULL, is_superseded 0) on 2026-12-18; 160 targets sampled with seed 1,
           same length window, uniform over the store, so the target ages are the store's (p10/50/90 17/70/274 days)

Arms:
  fts5        recall()'s match and bm25: SQLite FTS5 porter unicode61 over summary + tags, query = OR of quoted prefix
              terms (turso._escape_fts5_server), bm25(0, 1, 1); unmatched memories rank last
  deployed    fts5 times recall()'s multipliers, as deployed. Age = julianday(NOW) - julianday(t) by SQLite itself.
              Where julianday(t) is NULL (three memories hold text in t) the SQL composite is NULL and ORDER BY ...
              ASC puts the row FIRST in every result that matches it; it does here too
  bm25        bm25s lucene k1 0.9 b 0.4, stemmed, stopwords removed, summary only
  shimmer     minishlab/shimmer, stock;  shimmer_w: the wider codebook (shimmer/codebook/model-winner), unpruned
  tfidf       word 1-2 + char_wb 3-5 TF-IDF, cosine (sparseup-tag-probe's recipe)
  rrf(a,b)    RRF k 60 over each arm's top 100;  z(a,b): z-scores summed over the union of each arm's top 100.
              Fusions take raw fts5 as the lexical leg.
Ablation: the fts5 matches re-ranked under each VARIANTS coefficient set. Every variant but "deployed" takes a
junk t's age from created_at, so it measures the formula rather than the three bad rows.
Memory text and queries are private: they stay in data/ (gitignored); results hold metrics only.
"""
import json
import re
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

import numpy as np
from scipy.sparse import diags, hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from _lib.paths import experiment

SHIM = experiment("shimmer")
sys.path.insert(0, str(SHIM / "eval"))
from common import N_BOOT, SEED, bm25_scores, boot_idx, load_shimmer, paired_ci, r4  # noqa: E402

HERE = Path(__file__).resolve().parent
DATA, RESULTS = HERE / "data", HERE / "results"
WIDE = SHIM / "codebook" / "model-winner"
NOW = datetime(2026, 12, 18)
POOL, NEG = 100, -1e30
NAMES = ["hit@1", "hit@5", "hit@10", "mrr@10"]
VARIANTS = {  # name: (priority, recency, confidence coefficients, repair junk t)
    "deployed": (0.3, 0.01, 0.15, False),
    "deployed formula, t repaired": (0.3, 0.01, 0.15, True),
    "no priority": (0.0, 0.01, 0.15, True),
    "no recency": (0.3, 0.0, 0.15, True),
    "no confidence": (0.3, 0.01, 0.0, True),
    "recency 0.001": (0.3, 0.001, 0.15, True),
    "priority 0.1, recency 0.001": (0.1, 0.001, 0.15, True),
    "confidence only": (0.0, 0.0, 0.15, True),
    "raw bm25": (0.0, 0.0, 0.0, True),
}
AGE_BUCKETS = [(0, 30), (30, 90), (90, 1e9)]


# ------------------------------------------------------------------ data
def fetch_rows(where, params=()):
    sys.path.insert(0, "/mnt/skills/user/remembering")
    from scripts import memory
    return memory._exec("SELECT id, summary, tags, t, priority, confidence, created_at FROM memories " + where, list(params))


def load_fixture():
    tj = json.load(open(SHIM / "eval" / "data" / "memories" / "texts.json"))
    assert not tj["missing"] and not tj["drift"], "run shimmer/eval/fetch_memories.py"
    ids, texts = tj["ids"], tj["texts"]
    f = DATA / "fixture_meta.json"
    meta = json.load(open(f)) if f.exists() else {}
    if not meta or "created_at" not in next(iter(meta.values())):
        meta = {}
        for i in range(0, len(ids), 200):
            ch = ids[i:i + 200]
            for r in fetch_rows(f"WHERE id IN ({','.join('?' * len(ch))})", ch):
                meta[r["id"]] = {k: r[k] for k in ("tags", "t", "priority", "confidence", "created_at")}
        f.write_text(json.dumps(meta))
    return ids, texts, meta


def load_live():
    f = DATA / "live.json"
    if not f.exists():
        f.write_text(json.dumps({"fetched": NOW.date().isoformat(),
                                 "rows": fetch_rows("WHERE deleted_at IS NULL AND is_superseded = 0")}))
    rows = json.load(open(f))["rows"]
    return ([r["id"] for r in rows], [r["summary"] or "" for r in rows],
            {r["id"]: {k: r[k] for k in ("tags", "t", "priority", "confidence", "created_at")} for r in rows})


def load_queries(prefix):
    Q = json.load(open(DATA / f"{prefix}_queries_0.json")) + json.load(open(DATA / f"{prefix}_queries_1.json"))
    return [q for q in Q if q.get("free") and q.get("reworded")]


# ------------------------------------------------------------------ recall()'s ranking
def fts5_query(q):  # turso._escape_fts5_server
    s = q
    for ch in '"*():^':
        s = s.replace(ch, " ")
    words = [w.strip() for w in s.split() if w.strip() and w.upper() not in {"AND", "OR", "NOT", "NEAR"}]
    return " OR ".join(f'"{w}"*' for w in words) if words else '""'


def tags_text(raw):
    try:
        t = json.loads(raw) if isinstance(raw, str) else (raw or [])
    except Exception:
        return raw or ""
    return " ".join(map(str, t)) if isinstance(t, list) else str(t)


def sql_num(v, null):
    """SQLite arithmetic on a column value: NULL -> the COALESCE default; non-numeric text (e.g. 'high') -> 0."""
    if v is None:
        return null
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def age_days(ts):
    """julianday(NOW) - julianday(t) by SQLite itself; NaN where julianday(t) is NULL."""
    con = sqlite3.connect(":memory:")
    now = con.execute("SELECT julianday(?)", (NOW.strftime("%Y-%m-%d %H:%M:%S"),)).fetchone()[0]
    out = []
    for t in ts:
        jd = con.execute("SELECT julianday(?)", (t,)).fetchone()[0]
        out.append(np.nan if jd is None else now - jd)
    return np.array(out, dtype=np.float64)


def ages(ids, meta, repair):
    a = age_days([meta[m]["t"] for m in ids])
    if repair:
        bad = np.isnan(a)
        if bad.any():
            a[bad] = age_days([meta[m]["created_at"] for m, b in zip(ids, bad) if b])
    return a


def composite_mult(ids, meta, prio, rec, conf, repair):
    """recall()'s multipliers; NaN (the SQL NULL) where the recency term meets an unparseable t and repair is off."""
    pr = np.array([sql_num(meta[m].get("priority"), 0.0) for m in ids])
    cf = np.array([sql_num(meta[m].get("confidence"), 0.5) for m in ids])
    rf = np.ones(len(ids)) if rec == 0 else 1 / (1 + ages(ids, meta, repair) * rec)
    return (1 + pr * prio) * rf * (1 + cf * conf)


def apply_mult(S, mult):
    """Matched rows score S*mult; a NULL composite sorts FIRST under SQLite's ORDER BY ... ASC."""
    C = np.where(S > NEG / 2, S * np.nan_to_num(mult, nan=1.0)[None, :], NEG)
    return np.where(np.isnan(mult)[None, :] & (S > NEG / 2), 1e29, C)


def fts5_scores(ids, texts, meta, queries):
    con = sqlite3.connect(":memory:")
    con.execute("CREATE VIRTUAL TABLE f USING fts5(id UNINDEXED, summary, tags, tokenize='porter unicode61')")
    con.executemany("INSERT INTO f(rowid, id, summary, tags) VALUES (?,?,?,?)",
                    [(i, m, t, tags_text(meta[m]["tags"])) for i, (m, t) in enumerate(zip(ids, texts))])
    S = np.full((len(queries), len(ids)), NEG)
    for j, q in enumerate(queries):
        for rowid, b in con.execute("SELECT rowid, bm25(f, 0, 1.0, 1.0) FROM f WHERE f MATCH ?", (fts5_query(q),)):
            S[j, rowid] = -b  # FTS5 bm25 is negative, more negative = better
    return S


# ------------------------------------------------------------------ other arms
def wide_scores(texts, queries):
    from model2vec.sparse import SparseStaticModel
    m = SparseStaticModel.from_pretrained(str(WIDE), force_download=False)
    D = m.encode_document(list(texts)).tocsr()
    if "hygiene" in m.config:  # the index-side qw_cut, as shimmer/codebook/eval_grid.py applies it
        D = (D @ diags((m.query_weights >= 0.1).astype(np.float32))).tocsr()
    return (m.encode_query(list(queries)) @ D.T).toarray()


def top(s, n=POOL):
    o = np.argsort(-s, kind="stable")[:n]
    return o[s[o] > NEG / 2]


def rrf(sa, sb, k=60):
    out = np.full(len(sa), NEG)
    for s in (sa, sb):
        t = top(s)
        out[t] = np.where(out[t] > NEG / 2, out[t], 0) + 1.0 / (k + np.arange(1, len(t) + 1))
    return out


def zf(sa, sb):
    out = np.full(len(sa), NEG)
    cand = np.union1d(top(sa), top(sb))
    if len(cand) == 0:
        return out
    f = 0
    for s in (sa, sb):
        x = np.where(s[cand] > NEG / 2, s[cand], np.nan)
        x = np.where(np.isnan(x), np.nanmin(x) if np.isfinite(x).any() else 0, x)
        f = f + (x - x.mean()) / (x.std() + 1e-9)
    out[cand] = f
    return out


# ------------------------------------------------------------------ scoring
def metrics(s, tgt):
    if s[tgt] <= NEG / 2:
        return 0.0, 0.0, 0.0, 0.0
    rank = 1 + int((s > s[tgt]).sum())
    return float(rank == 1), float(rank <= 5), float(rank <= 10), 1.0 / rank if rank <= 10 else 0.0


def content_overlap(q, text):
    import Stemmer
    from bm25s.stopwords import STOPWORDS_EN
    st = Stemmer.Stemmer("english")
    tok = lambda s: {st.stemWord(w) for w in re.findall(r"[a-z0-9]+", s.lower()) if w not in STOPWORDS_EN and len(w) > 2}
    qt = tok(q)
    return len(qt & tok(text)) / max(len(qt), 1)


def summarize(per, base, idx):
    res = {a: {m: r4(per[a][:, i].mean()) for i, m in enumerate(NAMES)} for a in per}
    deltas = {f"{a}-{base}": {m: {k: r4(v) for k, v in paired_ci(per[a][:, i] - per[base][:, i], idx).items()}
                              for i, m in enumerate(NAMES)} for a in per if a != base}
    return res, deltas


def run(label, ids, texts, meta, Q, sh):
    pos = {m: i for i, m in enumerate(ids)}
    Q = [q for q in Q if q["id"] in pos]
    tg = np.array([pos[q["id"]] for q in Q])
    pr = np.array([sql_num(meta[m].get("priority"), 0.0) for m in ids])
    tage = ages(ids, meta, True)[tg]
    out = {"n_memories": len(ids), "n_queries": len(Q),
           "null_julianday_t": int(np.isnan(age_days([meta[m]["t"] for m in ids])).sum()),
           "target_age_days_p10_p50_p90": [r4(x) for x in np.percentile(tage, [10, 50, 90])],
           "target_priority_counts": {str(p): int((pr[tg] == p).sum()) for p in np.unique(pr[tg])}, "sets": {}}
    D = sh.encode_document(list(texts))
    vw = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=2)
    vc = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, min_df=2)
    vw.fit(texts), vc.fit(texts)
    X = normalize(hstack([vw.transform(texts), vc.transform(texts)]).tocsr())
    mults = {v: composite_mult(ids, meta, *co) for v, co in VARIANTS.items()}
    idx = boot_idx(len(Q))
    for set_name in ("free", "reworded"):
        qs = [q[set_name] for q in Q]
        S_fts = fts5_scores(ids, texts, meta, qs)
        S_bm, _ = bm25_scores(texts, qs, stopwords="en", k1=0.9, b=0.4)
        S_sh = (sh.encode_query(qs) @ D.T).toarray()
        arms = {"fts5": S_fts, "deployed": apply_mult(S_fts, mults["deployed"]),
                "bm25": np.where(S_bm > 0, S_bm, NEG), "shimmer": np.where(S_sh > 0, S_sh, NEG),
                "tfidf": (normalize(hstack([vw.transform(qs), vc.transform(qs)]).tocsr()) @ X.T).toarray()}
        if WIDE.exists():
            S_w = wide_scores(texts, qs)
            arms["shimmer_w"] = np.where(S_w > 0, S_w, NEG)
        for b in [x for x in ("shimmer", "shimmer_w", "tfidf") if x in arms]:
            arms[f"rrf(fts5,{b})"] = np.stack([rrf(arms["fts5"][j], arms[b][j]) for j in range(len(qs))])
            arms[f"z(fts5,{b})"] = np.stack([zf(arms["fts5"][j], arms[b][j]) for j in range(len(qs))])
        per = {a: np.array([metrics(S[j], tg[j]) for j in range(len(qs))]) for a, S in arms.items()}
        res, d_fts5 = summarize(per, "fts5", idx)
        vper = {v: np.array([metrics(C[j], tg[j]) for j in range(len(qs))])
                for v, C in ((v, apply_mult(S_fts, mults[v])) for v in VARIANTS)}
        vres, vd_dep = summarize(vper, "deployed", idx)
        _, vd_rep = summarize(vper, "deployed formula, t repaired", idx)
        by_age = {}
        for lo, hi in AGE_BUCKETS:
            sel = (tage >= lo) & (tage < hi)
            if not sel.any():
                continue
            by_age[f"{lo}-{int(hi) if hi < 1e8 else 'max'}d"] = {
                "n": int(sel.sum()), **{v: {"hit@5": r4(vper[v][sel, 1].mean()), "mrr@10": r4(vper[v][sel, 3].mean())}
                                        for v in ("deployed formula, t repaired", "recency 0.001", "no recency", "raw bm25")}}
        by_pr = {str(p): {"n": int((pr[tg] == p).sum()), **{v: r4(vper[v][pr[tg] == p, 1].mean())
                                                           for v in ("deployed formula, t repaired", "raw bm25")}}
                 for p in np.unique(pr[tg])}
        ov = [content_overlap(q, texts[t]) for q, t in zip(qs, tg)]
        out["sets"][set_name] = {
            "arms": res, "deltas_vs_fts5": d_fts5, "ablation": vres, "ablation_deltas_vs_deployed": vd_dep,
            "ablation_deltas_vs_repaired": vd_rep, "hit@5_by_target_age": by_age, "hit@5_by_target_priority": by_pr,
            "target_unmatched": {a: int(sum(arms[a][j, tg[j]] <= NEG / 2 for j in range(len(qs)))) for a in arms},
            "query_content_overlap": {"mean": r4(np.mean(ov)), "share_zero": r4(np.mean(np.array(ov) == 0))}}
        print(label, set_name, json.dumps({a: (res[a]["hit@5"], res[a]["mrr@10"]) for a in arms}), flush=True)
        print(label, set_name, "ablation", json.dumps({v: (vres[v]["hit@5"], vres[v]["mrr@10"]) for v in vres}), flush=True)
    return out


def main():
    out = {"config": {"doc": __doc__.strip(), "variants": VARIANTS, "now": NOW.date().isoformat(),
                      "seed": SEED, "n_boot": N_BOOT}, "corpora": {}}
    sh = load_shimmer()
    out["corpora"]["fixture"] = run("fixture", *load_fixture(), load_queries("fixture"), sh)
    out["corpora"]["live"] = run("live", *load_live(), load_queries("live"), sh)
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "results.json").write_text(json.dumps(out, indent=1))
    print("wrote", RESULTS / "results.json")


if __name__ == "__main__":
    main()
