import os, glob, json, numpy as np
os.environ.update(OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1")
from scipy.stats import spearmanr
from scipy.sparse import diags
from huggingface_hub import hf_hub_download
from model2vec.sparse import SparseStaticModel
m = SparseStaticModel.from_pretrained("minishlab/shimmer", force_download=False)
C0 = m.embedding; d0 = C0.diagonal()
vocab = json.load(open(hf_hub_download("minishlab/shimmer", "tokenizer.json")))["model"]["vocab"]
words = [None] * len(vocab)
for w, i in vocab.items(): words[i] = w
cont = np.array([w.startswith("##") for w in words]); alpha = np.array([w.replace("##", "").isalpha() for w in words])
print("vocab", len(words), "## pieces", int(cont.sum()), "non-alpha", int((~alpha).sum()), "first 12:", words[:12], "sample 5000..5008:", words[5000:5008])
print("stock off-diag nnz", C0.nnz - len(d0), "rows with >=1 neighbour", int((np.diff(C0.indptr) > 1).sum()), "of which ##", int(((np.diff(C0.indptr) > 1) & cont).sum()))
fs = sorted(glob.glob("/home/user/experiments/shimmer-teacher/cache/eg2_doc/*.npz")); n = len(fs) * 500
P = np.concatenate([np.load(f)["pooled"] for f in fs]); W = np.concatenate([np.load(f)["wordmean"] for f in fs]); nt = np.concatenate([np.load(f)["ntok"] for f in fs])
print("tokens done", n, "| gemma tokens per entry: mean %.2f, share single %.2f" % (nt.mean(), (nt == 1).mean()))
d = d0[:n]; ww = ~cont[:n] & alpha[:n]
def rep(name, x):
    print("  spearman(blink diag, %-34s all %.3f | whole alpha words %.3f" % (name + ")", spearmanr(d, x).statistic, spearmanr(d[ww], x[ww]).statistic))
mu = P.mean(0); Pc = P - mu; Wc = W - W.mean(0)
rep("||wordmean hidden||", np.linalg.norm(W, axis=1)); rep("1-cos(pooled, centroid)", 1 - (P @ mu) / np.linalg.norm(mu))
rep("||pooled - centroid||", np.linalg.norm(Pc, axis=1)); rep("||wordmean - centroid||", np.linalg.norm(Wc, axis=1)); rep("n gemma tokens", nt.astype(float)); rep("vocab id (rank ~ rarity)", np.arange(n).astype(float))
# neighbour agreement with stock links inside the finished subset
S = C0[:n, :n].tolil(); S.setdiag(0); S = S.tocsr(); S.eliminate_zeros()
for name, X in [("pooled raw", P), ("pooled centred", Pc), ("wordmean centred", Wc)]:
    U = X / np.linalg.norm(X, axis=1, keepdims=True); hit = tot = 0; cs = []
    for a in range(0, n, 2000):
        G = U[a:a + 2000] @ U.T; G[np.arange(G.shape[0]), np.arange(a, a + G.shape[0])] = -1
        top = np.argpartition(-G, 15, axis=1)[:, :15]; cs.append(np.take_along_axis(G, top, 1).ravel())
        for i in range(G.shape[0]):
            s = S.indices[S.indptr[a + i]:S.indptr[a + i + 1]]
            if len(s): tot += len(s); hit += len(np.intersect1d(s, top[i]))
    cs = np.concatenate(cs)
    print("  %-17s recall of stock's links in EG2 top-15: %.3f (%d links) | top-15 cos pct 5/50/95: %.2f %.2f %.2f" % (name, hit / tot, tot, *np.percentile(cs, [5, 50, 95])))
ix = {w: i for i, w in enumerate(words)}
U = Pc / np.linalg.norm(Pc, axis=1, keepdims=True); U2 = Wc / np.linalg.norm(Wc, axis=1, keepdims=True)
for w in ["dog", "bank", "protein", "python", "running", "the", "tax", "##ing"]:
    i = ix.get(w)
    if i is None or i >= n: print(w, "not in finished subset"); continue
    st = [words[j] for j in C0.indices[C0.indptr[i]:C0.indptr[i + 1]] if j != i]
    print(" ", w, "| stock:", st[:10], "| eg2 pooled-c:", [words[j] for j in np.argsort(-(U @ U[i]))[1:9]], "| eg2 wordmean-c:", [words[j] for j in np.argsort(-(U2 @ U2[i]))[1:9]])
