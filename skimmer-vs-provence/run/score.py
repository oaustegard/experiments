"""Score every sentence of data/items.jsonl with one arm; write out/scores_<arm>.json.

    python3 run/score.py --arm provence|skimmer|bm25|random [--limit N]

Each paragraph is scored on its own with the question (as passages reach a pruner from a retriever); the title
goes in as context and is not scored. Output: {id: {"scores": [[per-sentence score] per paragraph], ...}} plus,
for Provence, "keep": {threshold: [[bool]]} and "rank": [per-paragraph rerank score], and "sec" per question.
Checkpointed: a rerun skips ids already scored.
"""
import argparse, json, random, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parents[1]
SKIMMER = HERE.parent / "tool-output-skimmer"


def load_items(limit=None):
    items = [json.loads(l) for l in open(HERE / "data/items.jsonl")]
    return items[:limit] if limit else items


def arm_provence():
    sys.path.insert(0, str(HERE / "run"))
    from provence import Provence, sentence_scores
    m = Provence()

    def f(it):
        out = {"scores": [], "keep": {"0.1": [], "0.5": []}, "rank": []}
        for p in it["paragraphs"]:
            mean_p, decide, rank = sentence_scores(m, it["question"], p["sents"], p["title"])
            out["scores"].append([round(x, 5) for x in mean_p]); out["rank"].append(round(rank, 4))
            for th in (0.1, 0.5):
                out["keep"][str(th)].append(decide[th])
        return out
    return f


def arm_skimmer():
    sys.path.insert(0, str(SKIMMER / "run"))
    from skim import load, score
    onnx = SKIMMER / "out/models/skimmer-17m/model_int8.onnx"        # tool-output-skimmer/run/fetch_models.sh
    sess, tok = load(str(onnx))

    def f(it):
        out = {"scores": []}
        for p in it["paragraphs"]:
            sc = score(sess, tok, it["question"], [p["title"]] + p["sents"])
            out["scores"].append([round(float(x), 5) for x in sc[1:]])
        return out
    return f


def arm_bm25():
    import bm25s

    def f(it):
        docs = [f"{p['title']}: {s}" for p in it["paragraphs"] for s in p["sents"]]
        r = bm25s.BM25(); r.index(bm25s.tokenize(docs, stopwords="en", show_progress=False), show_progress=False)
        q = bm25s.tokenize([it["question"]], stopwords="en", show_progress=False)
        res, sc = r.retrieve(q, k=len(docs), show_progress=False)
        flat = np.zeros(len(docs)); flat[res[0]] = sc[0]
        out, k = {"scores": []}, 0
        for p in it["paragraphs"]:
            out["scores"].append([round(float(x), 5) for x in flat[k:k + len(p["sents"])]]); k += len(p["sents"])
        return out
    return f


def arm_random():
    rng = random.Random(0)
    return lambda it: {"scores": [[rng.random() for _ in p["sents"]] for p in it["paragraphs"]]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arm", required=True, choices=["provence", "skimmer", "bm25", "random"])
    ap.add_argument("--limit", type=int)
    a = ap.parse_args()
    (HERE / "out").mkdir(exist_ok=True)
    path = HERE / f"out/scores_{a.arm}.json"
    done = json.load(open(path)) if path.exists() else {}
    f = globals()[f"arm_{a.arm}"]()
    items = load_items(a.limit)
    t_all = time.time()
    for n, it in enumerate(items):
        if it["id"] in done:
            continue
        t0 = time.time()
        r = f(it); r["sec"] = round(time.time() - t0, 3)
        done[it["id"]] = r
        if n % 25 == 0 or n == len(items) - 1:
            path.write_text(json.dumps(done))
            print(f"{a.arm} {n + 1}/{len(items)} {time.time() - t_all:.0f}s", flush=True)
    path.write_text(json.dumps(done))


if __name__ == "__main__":
    main()
