"""Score every sentence of data/papers.jsonl against the genre questions; write out/scores_<arm>.json.

    python3 run/score.py --arm provence|bm25|ckpt:NAME:PATH [--comb] [--limit N]

Per paper: {"q": [[score per sentence] per question]} (one pass per question), or with --comb {"s": [...]} (the
questions joined into one query, one pass). Provence and the skimmer checkpoints are the ones from
skimmer-vs-provence (`run/provence.py`; `out/<arm>/best.pt` there, or tool-output-skimmer's shipped best.pt).
The whole paper goes in as one passage; both models split it into 512-token windows that repeat the query.
Checkpointed per paper.
"""
import argparse, json, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
SVP = HERE.parent / "skimmer-vs-provence"
SKIM = HERE.parent / "tool-output-skimmer"
QUESTIONS = [
    "What problem does this paper address?",
    "What method or approach do the authors propose?",
    "What are the main results?",
    "How is the method evaluated, and on what data?",
    "What is the main contribution or conclusion of this work?",
]


def arm_provence():
    sys.path.insert(0, str(SVP / "run"))
    from provence import Provence, sentence_scores
    m = Provence()
    return lambda q, sents: sentence_scores(m, q, sents)[0]


def arm_ckpt(path):
    import torch
    sys.path.insert(0, str(SKIM / "run"))
    from transformers import AutoTokenizer
    from train import Skimmer, score
    torch.set_num_threads(4)
    name = "jhu-clsp/ettin-encoder-17m"
    tok = AutoTokenizer.from_pretrained(name); m = Skimmer(name)
    m.load_state_dict(torch.load(path, map_location="cpu")); m.eval()
    return lambda q, sents: [float(x) for x in score(m, [{"query": q, "lines": sents}], tok, 512, torch.device("cpu"))[0]]


def arm_bm25():
    import bm25s, numpy as np

    def f(q, sents):
        r = bm25s.BM25(); r.index(bm25s.tokenize(sents, stopwords="en", show_progress=False), show_progress=False)
        res, sc = r.retrieve(bm25s.tokenize([q], stopwords="en", show_progress=False), k=len(sents), show_progress=False)
        out = np.zeros(len(sents)); out[res[0]] = sc[0]
        return out.tolist()
    return f


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arm", required=True); ap.add_argument("--comb", action="store_true"); ap.add_argument("--limit", type=int)
    a = ap.parse_args()
    if a.arm.startswith("ckpt:"):
        _, name, ck = a.arm.split(":", 2); f = arm_ckpt(ck)
    else:
        name = a.arm; f = globals()[f"arm_{a.arm}"]()
    name += "_comb" if a.comb else ""
    (HERE / "out").mkdir(exist_ok=True)
    path = HERE / f"out/scores_{name}.json"
    done = json.loads(path.read_text()) if path.exists() else {}
    papers = [json.loads(l) for l in open(HERE / "data/papers.jsonl")][:a.limit]
    t_all = time.time()
    for n, p in enumerate(papers):
        if p["id"] in done:
            continue
        t0 = time.time()
        if a.comb:
            r = {"s": [round(x, 5) for x in f(" ".join(QUESTIONS), p["sents"])]}
        else:
            r = {"q": [[round(x, 5) for x in f(q, p["sents"])] for q in QUESTIONS]}
        r["sec"] = round(time.time() - t0, 2); done[p["id"]] = r
        path.write_text(json.dumps(done))
        print(f"{name} {n + 1}/{len(papers)} {time.time() - t_all:.0f}s", flush=True)


if __name__ == "__main__":
    main()
