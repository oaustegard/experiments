"""Where does Shimmer's BEIR-4 score come from? Ablate diag (term weight) and neighbours through the fixed formula.
Single-threaded; reuses eval/common.py + eval/beir.py. Unpruned ('full') index, so stock = 0.4251."""
import os, sys, json, time
os.environ.update(RAYON_NUM_THREADS="1", TOKENIZERS_PARALLELISM="false", OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1")
import numpy as np
from scipy.sparse import diags, csr_matrix
from scipy.stats import spearmanr
sys.path.insert(0, "/home/user/experiments/shimmer/eval")
import beir as B, common as Cm
m = Cm.load_shimmer()
C0 = m.embedding.copy(); d0 = C0.diagonal().astype(np.float32); n = len(d0)
O = (C0 - diags(d0)).tocsr(); R = (diags(1 / d0) @ O).tocsr()          # R[t,u] = (cos-0.4)/0.6
DS = ["scifact", "nfcorpus", "arguana", "fiqa"]
data = {}
for name in DS:
    dids, dtext, qids, qtext, qrel = B.load(name)
    ids, off = m._tokenize_flat(dtext, m.max_length); bag, ln = m._bag(ids, off)
    qi, qo = m._tokenize_flat(qtext, m.max_length); qbag, qln = m._bag(qi, qo)
    df = np.asarray((bag > 0).sum(0)).ravel().astype(np.float64)
    data[name] = dict(bag=bag, qbag=qbag, df=df, N=bag.shape[0], prep=B.prep_qrels(dids, qids, qrel), tk=Cm.tie_key(dids))
    print(name, bag.shape, qbag.shape, flush=True)
def idf_diag(df, N, present):
    idf = np.log(1 + (N - df + 0.5) / (df + 0.5))
    d = np.sqrt(idf)                                                       # query weight = d^2 = idf
    s = np.exp(np.mean(np.log(d0[present])) - np.mean(np.log(d[present])))  # match blink's geometric mean on seen types
    return (d * s).astype(np.float32)
def run(name, C, qw=None):
    D_ = data[name]; m.embedding = C
    if qw is not None: m._query_weights = qw.astype(np.float32)
    X = m._encode_document_batch(D_["bag"], None); Q = m._encode_query_batch(D_["qbag"].copy(), None)
    S = (Q @ X.T).toarray().astype(np.float32)
    qidx, ideal, npos, excl = D_["prep"]; top, _ = Cm.topn(S, 100, excl, D_["tk"]); nd, rc = Cm.metrics(top, qidx, ideal, npos)
    return float(nd.mean()), float(rc.mean()), X.nnz / X.shape[0]
I = diags(np.ones(n, np.float32)).tocsr(); one = np.ones(n, np.float32)
out = {}
for name in DS:
    D_ = data[name]; present = D_["df"] > 0
    di = idf_diag(D_["df"], D_["N"], present)
    dfo = sum(data[o]["df"] for o in DS if o != name); No = sum(data[o]["N"] for o in DS if o != name)
    do = idf_diag(dfo, No, present & (dfo > 0))
    rho_in = spearmanr(d0[present], D_["df"][present]).statistic
    V = {
        "stock (blink diag + blink nb)": (C0, None),
        "blink diag, no nb": (diags(d0).tocsr(), None),
        "uniform diag, no nb": (I, None),
        "uniform diag + blink nb": ((I + R).tocsr(), None),
        "query weight only (doc diag 1, qw=d^2)": (I, d0 ** 2),
        "doc diag only (qw=1)": (diags(d0).tocsr(), one),
        "in-corpus IDF diag, no nb": (diags(di).tocsr(), None),
        "in-corpus IDF diag + blink nb": ((diags(di) + diags(di) @ R).tocsr(), None),
        "other-3-corpora IDF diag, no nb": (diags(do).tocsr(), None),
        "other-3-corpora IDF diag + blink nb": ((diags(do) + diags(do) @ R).tocsr(), None),
    }
    out[name] = {"spearman(blink diag, df)": rho_in}
    for k, (C, qw) in V.items():
        t = time.time(); nd, rc, nz = run(name, C, qw); out[name][k] = [round(nd, 4), round(rc, 4), round(nz, 1)]
        print(f"{name:9s} {k:42s} nDCG@10 {nd:.4f} R@100 {rc:.4f} nnz {nz:.0f}  ({time.time()-t:.1f}s)", flush=True)
ks = [k for k in out[DS[0]] if not k.startswith("spearman")]
print("\nMACRO nDCG@10 / R@100")
for k in ks: print(f"{k:42s} {np.mean([out[d][k][0] for d in DS]):.4f} {np.mean([out[d][k][1] for d in DS]):.4f}")
print({d: round(out[d]['spearman(blink diag, df)'], 3) for d in DS})
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "decomp.json"), "w"), indent=1)
