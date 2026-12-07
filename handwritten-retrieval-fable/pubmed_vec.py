"""Term vectors from the PubMed sample: smoothed positive PMI of (term, sentence co-term) and
(term, MeSH heading of the abstract) counts, factorised by a randomised truncated SVD.
Classical count statistics and linear algebra only."""
import gzip, json, re, sys, numpy as np, scipy.sparse as sp
from multiprocessing import Pool
from common import *
from feats import sent_split
PM = DATA / "pubmed"; CACHE = HERE / "cache"

def target_vocab():
    stems, qstems = {}, set()
    for name in ("scifact", "nfcorpus"):
        corpus, queries, _ = load(name)
        for d in corpus.values():
            for s in set(words(d["title"] + " " + d["text"])): stems[s] = stems.get(s, 0) + 1
        for q in queries.values(): qstems |= set(words(q))
    keep = [s for s, c in stems.items() if c >= 2] + [s for s in qstems if stems.get(s, 0) < 2]
    return sorted(set(keep))

def work(args):
    path, vocab = args
    ix = {s: i for i, s in enumerate(vocab)}
    cache = {}
    tok = re.compile(r"[a-z0-9]+")
    import Stemmer; st = Stemmer.Stemmer("english")
    rows, cols, drows, dcols, mesh = [], [], [], [], []
    ns = nd = 0
    for line in gzip.open(path, "rt"):
        r = json.loads(line)
        dset = set()
        for s in [r["t"]] + sent_split(r["a"]):
            ids = set()
            for w in tok.findall(s.lower()):
                j = cache.get(w)
                if j is None:
                    j = cache[w] = -1 if w in STOP else ix.get(st.stemWord(w), -1)
                if j >= 0: ids.add(j)
            if len(ids) >= 2:
                rows.extend([ns] * len(ids)); cols.extend(ids); ns += 1
            dset |= ids
        drows.extend([nd] * len(dset)); dcols.extend(dset); mesh.append(r["m"]); nd += 1
    Xs = sp.csr_matrix((np.ones(len(rows), np.float32), (rows, cols)), shape=(ns, len(vocab)))
    Xd = sp.csr_matrix((np.ones(len(drows), np.float32), (drows, dcols)), shape=(nd, len(vocab)))
    return Xs, Xd, mesh

def ppmi(C, alpha=0.75):
    C = C.astype(np.float32)
    rs = C.sum(1, keepdims=True); cs = C.sum(0, keepdims=True) ** alpha
    tot = C.sum(); cst = cs.sum()
    np.maximum(C, 1e-12, out=C); np.log(C, out=C)
    C -= np.log(np.maximum(rs, 1e-12)); C -= np.log(np.maximum(cs, 1e-12)); C += np.log(cst)
    np.maximum(C, 0, out=C)
    return C

def rsvd(blocks, k=300, over=40, power=3, seed=0):
    rng = np.random.RandomState(seed)
    def A(X): return sum(B @ X[o:o + B.shape[1]] for B, o in zip(blocks, offs))
    def At(Y): return np.concatenate([B.T @ Y for B in blocks], 0)
    offs = np.cumsum([0] + [B.shape[1] for B in blocks])[:-1]
    n = sum(B.shape[1] for B in blocks)
    Y = A(rng.randn(n, k + over).astype(np.float32))
    for _ in range(power):
        Y, _ = np.linalg.qr(Y); Z, _ = np.linalg.qr(At(Y)); Y = A(Z)
    Qm, _ = np.linalg.qr(Y)
    Bm = At(Qm).T
    U, S, _ = np.linalg.svd(Bm, full_matrices=False)
    return (Qm @ U)[:, :k], S[:k]

if __name__ == "__main__":
    vocab = target_vocab(); print("vocab", len(vocab), flush=True)
    files = sorted(PM.glob("*.jsonl.gz"))
    V = len(vocab)
    C = np.zeros((V, V), np.float32)
    mix, Cm_parts = {}, []
    df = np.zeros(V)
    with Pool(3) as pool:
        for n, (Xs, Xd, mesh) in enumerate(pool.imap(work, [(f, vocab) for f in files])):
            C += (Xs.T @ Xs).toarray()
            df += np.asarray(Xd.sum(0)).ravel()
            r, c = [], []
            for i, ms in enumerate(mesh):
                for m in ms:
                    j = mix.setdefault(m, len(mix)); r.append(i); c.append(j)
            M = sp.csr_matrix((np.ones(len(r), np.float32), (r, c)), shape=(len(mesh), 40000))
            Cm_parts.append((Xd.T @ M).tocsr())
            print(n, Xs.shape, len(mix), flush=True)
    Cm = sum(Cm_parts[1:], Cm_parts[0])[:, :len(mix)]
    mdf = np.asarray(Cm.sum(0)).ravel(); mk = np.where(mdf >= 200)[0]
    Cm = Cm[:, mk].toarray()
    np.fill_diagonal(C, 0)
    print("ppmi", C.shape, Cm.shape, flush=True)
    C = ppmi(C); Cm = ppmi(Cm)
    U, S = rsvd([C, Cm], k=300)
    T = U * np.sqrt(S)[None, :]
    np.save(CACHE / "pm_vec.npy", T.astype(np.float32)); np.save(CACHE / "pm_df.npy", df)
    json.dump(vocab, open(CACHE / "pm_vocab.json", "w"))
    Tn = T / (np.linalg.norm(T, axis=1, keepdims=True) + 1e-9)
    ix = {s: i for i, s in enumerate(vocab)}
    for w in ["cholesterol", "infarct", "obes", "tumor", "vegan", "statin"]:
        if w in ix:
            o = np.argsort(-(Tn @ Tn[ix[w]]))[:8]; print(w, [vocab[j] for j in o])
