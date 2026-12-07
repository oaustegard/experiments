"""Rebuild the Shimmer codebook from minishlab/blink-8M in closed form, optionally wider, hygienic, with jargon rows.

    python3 build_codebook.py --neighbours 40 --min-cos 0.25 [--hygiene] [--jargon FILE] --out DIR

The closed form is Fable's (probe/p14.py `codebook`, which cannot be imported: that file runs its experiment at
import): C[t,t] = |e_t| / median|e|; for the N nearest tokens u of t with cos >= C,
C[t,u] = (cos - C)/(1 - C) * C[t,t].  N=15, C=0.4 reproduces stock exactly; it is asserted on every run.

--hygiene: rows whose query weight diag^2 is < 0.1 keep their diagonal and lose every expansion (stopwords, punctuation).
  The matching index-side rule (drop dimensions with query weight < 0.1) is recorded as config "qw_cut" and applied by
  index builders (eval_grid.py does); it is not part of the matrix, because zeroing a diagonal would change the length norm.
--jargon FILE: JSON {"words": [...], "aliases": [[surface, word], ...]}. Each word is appended to the WordPiece vocab (id
  30000+i, whole-word match by greedy longest-match) with a diagonal-only row C[new,new] = 1.0. Aliases are written to
  aliases.json in the model dir, to be applied to text before tokenizing (apply_aliases below).
"""
import argparse
import json
import re
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix, diags, lil_matrix

HERE = Path(__file__).resolve().parent
CACHE = HERE / "cache"
K = 40


def load_stock():
    from model2vec.sparse import SparseStaticModel
    return SparseStaticModel.from_pretrained("minishlab/shimmer", force_download=False)


def blink_neighbours():
    """norms, and the 40 nearest neighbours (index, cosine) of every token in blink-8M; cached."""
    f = CACHE / "blink_top40.npz"
    if f.exists():
        z = np.load(f)
        return z["norms"], z["idx"], z["sim"]
    from model2vec import StaticModel
    b = StaticModel.from_pretrained("minishlab/blink-8M", force_download=False)
    E = np.asarray(b.embedding, dtype=np.float32)
    norms = np.linalg.norm(E, axis=1)
    U = E / norms[:, None]
    n = len(E)
    idx = np.zeros((n, K), dtype=np.int32)
    sim = np.zeros((n, K), dtype=np.float32)
    for a in range(0, n, 2000):
        S = U[a:a + 2000] @ U.T
        S[np.arange(S.shape[0]), np.arange(a, a + S.shape[0])] = -1
        ti = np.argpartition(S, -K, axis=1)[:, -K:]
        ts = np.take_along_axis(S, ti, 1)
        o = np.argsort(-ts, 1)
        idx[a:a + 2000] = np.take_along_axis(ti, o, 1)
        sim[a:a + 2000] = np.take_along_axis(ts, o, 1)
    CACHE.mkdir(exist_ok=True)
    np.savez(f, norms=norms, idx=idx, sim=sim)
    return norms, idx, sim


def codebook(n_nb=15, min_sim=0.4, nw=1.0, _cache={}):
    if not _cache:
        _cache["v"] = blink_neighbours()
    norms, top_idx, top_sim = _cache["v"]
    n = len(norms)
    d = norms / np.median(norms)
    m = top_sim[:, :n_nb] >= min_sim
    rr = np.repeat(np.arange(n), n_nb).reshape(n, n_nb)[m]
    cc = top_idx[:, :n_nb][m]
    vv = nw * ((top_sim[:, :n_nb] - min_sim) / (1 - min_sim))[m] * d[rr]
    return csr_matrix((np.concatenate([d, vv]), (np.concatenate([np.arange(n), rr]), np.concatenate([np.arange(n), cc]))),
                      shape=(n, n), dtype=np.float32)


def hygiene(C, row_cut=0.1):
    d = C.diagonal()
    keep = (d ** 2 >= row_cut).astype(np.float32)
    return (diags(keep) @ (C - diags(d)) + diags(d)).tocsr()


def assert_stock(stock):
    C = codebook(15, 0.4)
    diff = abs(stock.embedding - C)
    mx = float(diff.max())
    msg = f"stock reproduction: nnz stock {stock.embedding.nnz} rebuilt {C.nnz}, max |diff| {mx:.3e}"
    print(msg)
    assert stock.embedding.nnz == 76292 and C.nnz == 76292 and mx == 0.0, msg
    return msg


def add_jargon(C, tok_json, words):
    """Append whole-word vocab entries with diagonal-only rows. Returns (C_ext, tokenizer_json_str, added)."""
    tj = json.loads(tok_json)
    vocab = tj["model"]["vocab"]
    n0 = len(vocab)
    added = []
    for w in words:
        w = w.lower()
        if w in vocab:
            continue
        vocab[w] = n0 + len(added)
        added.append(w)
    n = n0 + len(added)
    L = lil_matrix((n, n), dtype=np.float32)
    L[:n0, :n0] = C
    for i in range(n0, n):
        L[i, i] = 1.0
    return L.tocsr(), json.dumps(tj), added


def apply_aliases(text, aliases):
    """Rewrite surface forms to their canonical word before tokenizing (case-insensitive, whole words, longest first)."""
    for s, t in sorted(aliases, key=lambda p: -len(p[0])):
        text = re.sub(r"(?<![\w])" + re.escape(s) + r"(?![\w])", t, text, flags=re.I)
    return text


def build(n_nb, min_cos, hyg=False, jargon=None):
    from model2vec.sparse import SparseStaticModel
    from tokenizers import Tokenizer
    stock = load_stock()
    C = codebook(n_nb, min_cos)
    if hyg:
        C = hygiene(C)
    tok_str = stock.tokenizer.to_str()
    aliases, added = [], []
    if jargon:
        J = json.load(open(jargon))
        C, tok_str, added = add_jargon(C, tok_str, J["words"])
        aliases = J.get("aliases", [])
    cfg = {k: v for k, v in stock.config.items()}
    cfg["codebook"] = {"n_neighbours": n_nb, "neighbour_weight": 1.0, "min_similarity": min_cos,
                       "norm_scale": cfg.get("codebook", {}).get("norm_scale", 1254.419921875)}
    if hyg:
        cfg["hygiene"] = {"row_cut": 0.1, "qw_cut": 0.1}
    m = SparseStaticModel(vectors=C, tokenizer=Tokenizer.from_str(tok_str), config=cfg, base_model_name="minishlab/blink-8M",
                          language=stock.language, max_length=stock.max_length, k1=stock.k1,
                          norm_coefficient=stock.norm_coefficient, length_exponent=stock.length_exponent)
    return m, aliases, added


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--neighbours", type=int, required=True)
    ap.add_argument("--min-cos", type=float, required=True)
    ap.add_argument("--hygiene", action="store_true")
    ap.add_argument("--jargon")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    assert_stock(load_stock())
    m, aliases, added = build(a.neighbours, a.min_cos, a.hygiene, a.jargon)
    out = Path(a.out)
    m.save_pretrained(out)
    if aliases:
        (out / "aliases.json").write_text(json.dumps(aliases))
    print(f"wrote {out}: shape {m.embedding.shape} nnz {m.embedding.nnz}, {len(added)} jargon rows, {len(aliases)} aliases")


if __name__ == "__main__":
    main()
