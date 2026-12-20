"""Round 3 check: does each arm's best sentence support the abstract sentence it was found for? A blind model judge.

    python3 run/judge.py emit      # writes out/judge_prompt.txt and out/judge_key.json
    claude -p < out/judge_prompt.txt > out/judge_raw.txt   # a Claude model as the judge
    python3 run/judge.py score     # writes results/judge.json

ROUGE against the claim rewards shared bigrams, which is what BM25 ranks by, so it cannot say whether the skimmer's
different picks are paraphrases or misses. Here 120 abstract sentences, drawn at random (seed 0), each get the top
sentence from the skimmer, BM25 and their fusion. Each distinct (claim, sentence) pair is shown once, shuffled, with
no arm named, and rated 2 (states or directly evidences the claim), 1 (same topic, partial), 0 (does not support).
Prediction, written before the judge ran: BM25's top sentence is rated 2 more often than the skimmer's, by 10 points
or more, and the fusion falls between them.
"""
import json, random, re, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parents[1]
ARMS = ("mix_squad_hotpot", "bm25", "hybrid")
N = 120


def claims(abstract):
    return [s for s in re.split(r"(?<=[.?!])\s+", abstract) if len(s.split()) >= 4]


def emit():
    papers = {p["id"]: p for p in map(json.loads, open(HERE / "data/papers.jsonl"))}
    scores = {a: json.loads((HERE / f"out/support_{a}.json").read_text()) for a in ARMS}
    pool = [(pid, k) for pid, p in papers.items() for k in range(len(claims(p["abstract"])))]
    pick = random.Random(0).sample(pool, N)
    pairs, key = {}, []
    for pid, k in pick:
        c = claims(papers[pid]["abstract"])[k]
        row = {"claim": c, "arms": {}}
        for a in ARMS:
            i = int(np.argmax(scores[a][pid]["q"][k]))
            s = papers[pid]["sents"][i]
            pairs.setdefault((c, s), len(pairs))
            row["arms"][a] = pairs[(c, s)]
        key.append(row)
    items = list(pairs.items())
    order = list(range(len(items))); random.Random(1).shuffle(order)
    shown = [{"id": n, "claim": items[j][0][0], "sentence": items[j][0][1]} for n, j in enumerate(order)]
    remap = {j: n for n, j in enumerate(order)}
    for row in key:
        row["arms"] = {a: remap[j] for a, j in row["arms"].items()}
    (HERE / "out/judge_key.json").write_text(json.dumps(key, indent=1))
    prompt = (
        "Each item below pairs a CLAIM from a research paper's abstract with one SENTENCE from the body of the same "
        "paper (lowercased, with maths removed). Rate how well the sentence supports the claim:\n"
        "2 = the sentence states the claim, or gives direct evidence for it (a result, a definition, the method step it names)\n"
        "1 = same topic, and supports part of the claim, or only by implication\n"
        "0 = does not support the claim\n"
        "Judge each item on its own. Reply with one JSON object and nothing else: {\"<id>\": <0|1|2>, ...} covering every id.\n\n"
        + "\n\n".join(f"[{x['id']}]\nCLAIM: {x['claim']}\nSENTENCE: {x['sentence']}" for x in shown))
    (HERE / "out/judge_prompt.txt").write_text(prompt)
    print(f"{N} claims, {len(shown)} distinct pairs, {len(prompt.split())} words in the prompt")


def score():
    key = json.loads((HERE / "out/judge_key.json").read_text())
    raw = (HERE / "out/judge_raw.txt").read_text()
    rating = {int(k): v for k, v in json.loads(raw[raw.index("{"):raw.rindex("}") + 1]).items()}
    need = {j for row in key for j in row["arms"].values()}
    missing = sorted(need - rating.keys())
    if missing:
        sys.exit(f"the judge skipped {len(missing)} items: {missing[:10]}")
    rng = np.random.default_rng(0)
    ci = lambda x: [round(float(np.mean(x)), 3)] + [round(float(v), 3) for v in np.percentile(
        [np.mean(rng.choice(x, len(x))) for _ in range(2000)], [2.5, 97.5])]
    r = {a: np.array([rating[row["arms"][a]] for row in key]) for a in ARMS}
    out = {"claims": len(key), "pairs_rated": len(need),
           "share_rated_2": {a: ci((v == 2).astype(float)) for a, v in r.items()},
           "share_rated_1_or_2": {a: ci((v >= 1).astype(float)) for a, v in r.items()},
           "mean_rating": {a: round(float(v.mean()), 3) for a, v in r.items()},
           "paired_rated_2_minus_skimmer": {a: ci((r[a] == 2).astype(float) - (r["mix_squad_hotpot"] == 2))
                                            for a in ARMS if a != "mix_squad_hotpot"},
           "same_top_sentence_as_skimmer": {a: round(float(np.mean([row["arms"][a] == row["arms"]["mix_squad_hotpot"]
                                                                    for row in key])), 3) for a in ARMS}}
    (HERE / "results/judge.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    {"emit": emit, "score": score}[sys.argv[1]]()
