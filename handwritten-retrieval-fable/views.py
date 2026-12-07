"""Compute and cache every label-free view for all queries of a dataset."""
import sys, json, numpy as np
from common import *
from feats import Index, sent_split

def sentence_views(ix, qtexts, k1=0.9, b=0.4):
    sents, off = [], [0]
    for t, x in zip(ix.titles, ix.texts):
        s = [t] + sent_split(x)
        sents.extend(s); off.append(len(sents))
    Cs = ix.V.counts([words(s) for s in sents])
    Ws = bm25_doc(Cs, k1, b, ix.idf)
    Q = ix.V.counts([words(q) for q in qtexts])
    out_max = np.zeros((len(qtexts), len(ix.dids)), np.float32)
    out_top2 = np.zeros_like(out_max)
    starts = np.array(off[:-1])
    for lo in range(0, len(qtexts), 256):
        S = dense(Q[lo:lo+256] @ Ws.T)
        out_max[lo:lo+256] = np.maximum.reduceat(S, starts, axis=1)
        # mean of two best sentences
        for j in range(len(starts)):
            seg = S[:, off[j]:off[j+1]]
            if seg.shape[1] >= 2:
                out_top2[lo:lo+256, j] = np.sort(seg, axis=1)[:, -2:].mean(1)
            else:
                out_top2[lo:lo+256, j] = seg[:, 0]
    return {"sent_max": out_max, "sent_top2": out_top2}

def build(name):
    corpus, queries, qrels = load(name)
    ix = Index(corpus)
    qids = sorted({q for s in qrels.values() for q in s if q in queries})
    qt = [queries[q] for q in qids]
    V = ix.views(qt, bm=(1.2, 0.75))
    V.update(sentence_views(ix, qt))
    np.savez(HERE / "cache" / f"{name}_views.npz", **V)
    json.dump({"qids": qids, "dids": ix.dids}, open(HERE / "cache" / f"{name}_ids.json", "w"))

if __name__ == "__main__":
    build(sys.argv[1])
