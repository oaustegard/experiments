"""BM25 (k1=1.2, b=0.75, title + text, Porter-family stemmer, stopwords) on the three test sets."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BM25, Vocab, count_matrix, load, ndcg10, run_from_scores, save_json, tokenize, HERE  # noqa: E402

out = {}
for name in ("arguana", "scifact", "nfcorpus"):
    corpus, queries, qrels = load(name)
    qids = list(qrels["test"])
    v = Vocab()
    D = count_matrix([tokenize(d["title"] + " " + d["text"]) for d in corpus], v)
    Q = count_matrix([tokenize(queries[q]) for q in qids], v, grow=False)
    out[name] = ndcg10(run_from_scores(BM25(D, 1.2, 0.75).score(Q), qids, [d["_id"] for d in corpus], k=1000),
                       qrels["test"])
    print(name, round(out[name], 2))
save_json(out, HERE / "results" / "baselines.json")
