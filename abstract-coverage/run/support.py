"""Round 3: the abstract as the question. Find the sentences of the paper that support each abstract sentence.

    python3 run/support.py [--arms mix_squad_hotpot,bm25] [--limit N]

Each abstract sentence is one query; the paper's sentences are scored against it by the skimmer (mix_squad_hotpot)
and by BM25, and the two rankings are fused (hybrid). Two measures, per paper:
  extract  ROUGE-2 recall against the abstract of a 250- and 500-word round-robin extract (one turn per claim).
           Circular by design: the query is the target. It says how close the picks come to the greedy oracle.
  support  per claim, ROUGE-2 recall of the claim by its top 3 picks, divided by the same for the 3 sentences that
           cover it best (a greedy per-claim oracle). 1.0 means the picks hold all the claim's bigrams that the
           paper holds anywhere.
Writes out/support_<arm>.json (checkpointed per paper) and results/support.json.
"""
import argparse, json, re, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "run"))
import score  # noqa: E402

BUDGETS = (250, 500)
SVP = HERE.parent / "skimmer-vs-provence/out"


def claims(abstract):
    return [s for s in re.split(r"(?<=[.?!])\s+", abstract) if len(s.split()) >= 4]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arms", default="mix_squad_hotpot,bm25"); ap.add_argument("--limit", type=int)
    a = ap.parse_args()
    papers = [json.loads(l) for l in open(HERE / "data/papers.jsonl")][:a.limit]
    for arm in a.arms.split(","):
        f = score.arm_bm25() if arm == "bm25" else score.arm_ckpt(str(SVP / arm / "best.pt"))
        path = HERE / f"out/support_{arm}.json"
        done = json.loads(path.read_text()) if path.exists() else {}
        t = time.time()
        for n, p in enumerate(papers):
            if p["id"] in done:
                continue
            done[p["id"]] = {"q": [[round(x, 5) for x in f(c, p["sents"])] for c in claims(p["abstract"])]}
            path.write_text(json.dumps(done))
            if n % 10 == 9:
                print(f"{arm} {n + 1}/{len(papers)} {time.time() - t:.0f}s", flush=True)
    hybrid(papers)
    evaluate(papers, a.arms.split(",") + ["hybrid"])


def hybrid(papers):
    """Reciprocal rank fusion (k=60) of the skimmer's and BM25's rankings: the cheap fix if BM25 wins."""
    a, b = (json.loads((HERE / f"out/support_{x}.json").read_text()) for x in ("mix_squad_hotpot", "bm25"))
    rank = lambda s: np.argsort(np.argsort(-np.array(s), kind="stable"), kind="stable")
    out = {p["id"]: {"q": [(1 / (60 + rank(x)) + 1 / (60 + rank(y))).round(6).tolist()
                           for x, y in zip(a[p["id"]]["q"], b[p["id"]]["q"])]} for p in papers}
    (HERE / "out/support_hybrid.json").write_text(json.dumps(out))


def fill(order, words, budget):                 # these three as in evaluate.py, which runs on import
    keep, used = [], 0
    for i in order:
        if i not in keep and used + words[i] <= budget:
            keep.append(i); used += words[i]
    return keep


def round_robin(qs, words, budget):
    ranks = [list(np.argsort(-np.array(s), kind="stable")) for s in qs]
    keep, used, ptr = [], 0, [0] * len(qs)
    while True:
        moved = False
        for k, r in enumerate(ranks):
            while ptr[k] < len(r) and (r[ptr[k]] in keep or used + words[r[ptr[k]]] > budget):
                ptr[k] += 1
            if ptr[k] < len(r):
                keep.append(r[ptr[k]]); used += words[r[ptr[k]]]; moved = True
        if not moved:
            return keep


def recall(p, keep):
    from rouge_score import rouge_scorer
    global _R
    _R = globals().get("_R") or rouge_scorer.RougeScorer(["rouge2"], use_stemmer=True)
    return None, _R.score(p["abstract"], " ".join(p["sents"][i] for i in sorted(keep)))["rouge2"].recall


def evaluate(papers, arms):
    from rouge_score import rouge_scorer
    R = rouge_scorer.RougeScorer(["rouge2"], use_stemmer=True)
    r2 = lambda ref, text: R.score(ref, text)["rouge2"].recall
    oracle_cache = json.loads((HERE / "out/oracle.json").read_text())   # evaluate.py's greedy oracle
    scores = {arm: json.loads((HERE / f"out/support_{arm}.json").read_text()) for arm in arms}
    ext = {arm: {b: [] for b in BUDGETS} for arm in arms + ["lead", "oracle"]}
    sup = {arm: [] for arm in arms}
    for p in papers:
        words = [len(s.split()) for s in p["sents"]]
        for b in BUDGETS:
            ext["lead"][b].append(recall(p, fill(range(len(words)), words, b))[1])
            ext["oracle"][b].append(recall(p, oracle_cache[f"{p['id']}:{b}"])[1])
            for arm in arms:
                ext[arm][b].append(recall(p, round_robin(scores[arm][p["id"]]["q"], words, b))[1])
        cs = claims(p["abstract"])
        per = [[r2(c, s) for s in p["sents"]] for c in cs]       # single-sentence recall, for the oracle's first pick
        for k, c in enumerate(cs):
            best, keep = 0.0, []
            for _ in range(3):                                   # greedy 3-sentence oracle for this claim
                cand = max((i for i in np.argsort(per[k])[::-1][:40] if i not in keep),
                           key=lambda i: r2(c, " ".join(p["sents"][j] for j in sorted(keep + [i]))))
                keep.append(cand)
            best = r2(c, " ".join(p["sents"][j] for j in sorted(keep)))
            if best < 0.05:
                continue                                         # the paper does not restate this claim at all
            for arm in arms:
                top = list(np.argsort(-np.array(scores[arm][p["id"]]["q"][k]), kind="stable")[:3])
                sup[arm].append(r2(c, " ".join(p["sents"][j] for j in sorted(top))) / best)
    rng = np.random.default_rng(0)
    boot = lambda x: [round(float(np.mean(x)), 3)] + [round(float(v), 3) for v in np.percentile(
        [np.mean(rng.choice(x, len(x))) for _ in range(2000)], [2.5, 97.5])]
    out = {"papers": len(papers),
           "extract_rouge2": {arm: {b: round(float(np.mean(v[b])), 3) for b in BUDGETS} for arm, v in ext.items()},
           "extract_vs_lead": {arm: {b: boot(np.array(ext[arm][b]) - np.array(ext["lead"][b])) for b in BUDGETS}
                               for arm in arms},
           "support_ratio": {arm: {"claims": len(v), "mean_ci": boot(np.array(v)),
                                   "share_ge_0.8": round(float(np.mean(np.array(v) >= 0.8)), 3)} for arm, v in sup.items()}}
    (HERE / "results/support.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
