"""Is the abstract inside the document? Best ROUGE-2 recall of the abstract by any 200-word window of the article.

    python3 run/leak_check.py      # writes results/leak_check.json

ccdv/arxiv-summarization keeps the abstract in its own field, apart from the article. If the article still carried
the abstract (or a copy of it), some window would recall nearly all of its bigrams. Windows step by 75 words.
"""
import json
from pathlib import Path
import numpy as np
from rouge_score import rouge_scorer

HERE = Path(__file__).resolve().parents[1]
R = rouge_scorer.RougeScorer(["rouge2"], use_stemmer=True)
best, at = [], []
for p in map(json.loads, open(HERE / "data/papers.jsonl")):
    w = " ".join(p["sents"]).split()
    scores = [(R.score(p["abstract"], " ".join(w[s:s + 200]))["rouge2"].recall, s) for s in range(0, max(1, len(w) - 150), 75)]
    r, s = max(scores)
    best.append(r); at.append(s / len(w))
best = np.array(best)
out = {"papers": len(best), "best_window_rouge2": {"median": round(float(np.median(best)), 3), "max": round(float(best.max()), 3),
       "over_0.6": int((best > 0.6).sum())}, "best_window_position_median": round(float(np.median(at)), 3)}
(HERE / "results/leak_check.json").write_text(json.dumps(out, indent=1))
print(json.dumps(out))
