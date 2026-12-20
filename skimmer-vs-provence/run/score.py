"""Score every sentence of data/items.jsonl with one arm; write out/scores_<arm>.json.

    python3 run/score.py --arm provence|skimmer|bm25|random [--limit N] [--dataset hotpot|2wiki]
    python3 run/score.py --arm ckpt:NAME:PATH/best.pt --dataset 2wiki     # a skimmer checkpoint, scored in PyTorch
    python3 run/score.py --arm ckpt:NAME:PATH/best.pt --pool max          # line score = max token logit, not mean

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


DATA = {"hotpot": "data/items.jsonl", "2wiki": "data/items_2wiki.jsonl"}


def load_items(limit=None, dataset="hotpot"):
    items = [json.loads(l) for l in open(HERE / DATA[dataset])]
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


def set_pool(pool):
    """Line score from token logits: 'mean' (what every checkpoint was trained with) or 'max' (scoring only)."""
    import torch, train
    if pool == "max":
        train.line_logits = lambda tl, items: [torch.stack([tl[b, a:e].max() for a, e in spans])
                                               for b, (_, spans, *_r) in enumerate(items)]


def arm_ckpt(path, pool="mean"):
    """A tool-output-skimmer checkpoint (train.py's Skimmer state dict), scored with train.py's own windowing."""
    import torch
    sys.path.insert(0, str(SKIMMER / "run"))
    from transformers import AutoTokenizer
    from train import Skimmer
    import train
    set_pool(pool)
    tscore = train.score
    torch.set_num_threads(4)
    name = "jhu-clsp/ettin-encoder-17m"
    tok = AutoTokenizer.from_pretrained(name); m = Skimmer(name)
    m.load_state_dict(torch.load(path, map_location="cpu")); m.eval()

    def f(it):
        S = [{"query": it["question"], "lines": [p["title"]] + p["sents"]} for p in it["paragraphs"]]
        sc = tscore(m, S, tok, 512, torch.device("cpu"))
        return {"scores": [[round(float(x), 5) for x in v[1:]] for v in sc]}
    return f


def arm_random():
    rng = random.Random(0)
    return lambda it: {"scores": [[rng.random() for _ in p["sents"]] for p in it["paragraphs"]]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arm", required=True, help="provence, skimmer, bm25, random, or ckpt:NAME:PATH")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--dataset", default="hotpot", choices=list(DATA))
    ap.add_argument("--pool", default="mean", choices=["mean", "max"])
    a = ap.parse_args()
    (HERE / "out").mkdir(exist_ok=True)
    if a.arm.startswith("ckpt:"):
        _, name, ck = a.arm.split(":", 2); f = arm_ckpt(ck, a.pool)
    else:
        name = a.arm; f = globals()[f"arm_{a.arm}"]()
    suffix = "" if a.dataset == "hotpot" else f"_{a.dataset}"
    path = HERE / f"out/scores_{name}{suffix}.json"
    done = json.load(open(path)) if path.exists() else {}
    items = load_items(a.limit, a.dataset)
    t_all = time.time()
    for n, it in enumerate(items):
        if it["id"] in done:
            continue
        t0 = time.time()
        r = f(it); r["sec"] = round(time.time() - t0, 3)
        done[it["id"]] = r
        if n % 25 == 0 or n == len(items) - 1:
            path.write_text(json.dumps(done))
            print(f"{name} {a.dataset} {n + 1}/{len(items)} {time.time() - t_all:.0f}s", flush=True)
    path.write_text(json.dumps(done))


if __name__ == "__main__":
    main()
