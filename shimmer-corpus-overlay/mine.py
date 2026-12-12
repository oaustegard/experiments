"""Build overlays from a corpus alone. No test or dev query is read here.

    python3 mine.py <msd|scifact|nfcorpus>

Writes overlays/<set>/<source>.json for:
  terms    one concept per corpus word the stock tokenizer breaks into pieces, and per hyphenated symbol
  abbrev   groups from "long form (SF)" patterns in the text (Schwartz and Hearst 2003)
  cooc1    terms + links to the words each term shares sentences with (PPMI)
  cooc2    terms + links to the words used in the same sentence contexts (cosine of PPMI rows)
  blink    terms + links to nearest neighbours in blink-8M, the static table Shimmer's codes come from
  ettin    terms + links to nearest neighbours under the packed Ettin-17m embedder
Edge weights are the raw similarity; run_overlay.py picks the floor and the scale on dev queries.
"""
import re
import sys
from collections import Counter

import numpy as np
from lib import (
    ROOT,
    WORD,
    Matcher,
    key,
    load_set,
    load_shimmer,
    norm_word,
    save_overlay,
)
from scipy.sparse import csr_matrix

MIN_DF = {"msd": 2, "scifact": 3, "nfcorpus": 3}
COMPOUND = re.compile(r"(?<![A-Za-z0-9-])[A-Za-z0-9α-ω]+(?:-[A-Za-z0-9α-ω]+){1,2}(?![A-Za-z0-9-])")
SENT = re.compile(r"(?<=[.!?;])\s+")
PAREN = re.compile(r"\(([^()]{2,60})\)")
K_NEIGHBOURS = 8


def mine_terms(docs, tok, min_df):
    """[(display surface, df)] for fragmented words and for hyphenated symbols, most frequent first."""
    df, shape = Counter(), {}
    for text in docs:
        seen = set()
        for w in WORD.findall(text):
            k = norm_word(w)
            if len(k) >= 3 and any(c.isalpha() for c in k):
                seen.add(k); shape.setdefault(k, Counter())[w] += 1
        for c in COMPOUND.findall(text):
            if any(ch.isdigit() for ch in c) or sum(ch.isupper() for ch in c) >= 2 or any("α" <= ch <= "ω" for ch in c):
                k = key(c); seen.add(k); shape.setdefault(k, Counter())[c] += 1
        df.update(seen)
    out = []
    for k, n in sorted(df.items(), key=lambda kv: (-kv[1], kv[0])):   # ties by key: most_common's tie order follows string hashing
        if n < min_df:
            break
        s = shape[k].most_common(1)[0][0]
        if "-" in s or len(tok.encode(k, add_special_tokens=False).tokens) >= 2:
            out.append((s, n))
    return out


def long_form(sf, cand):
    """The shortest tail of cand whose letters spell sf in order, the first one at a word start; None if there is none."""
    si, li = len(sf) - 1, len(cand) - 1
    while si >= 0:
        c = sf[si].lower()
        if not c.isalnum():
            si -= 1; continue
        while li >= 0 and (cand[li].lower() != c or (si == 0 and li > 0 and cand[li - 1].isalnum())):
            li -= 1
        if li < 0:
            return None
        li -= 1; si -= 1
    return cand[cand.rfind(" ", 0, li + 1) + 1:]


def mine_abbrev(docs):
    """Counter of (long form, short form) pairs found as "long form (SF)" or "SF (long form)"."""
    pairs = Counter()
    for text in docs:
        for m in PAREN.finditer(text):
            inner = re.split(r"[;,]", m.group(1))[0].strip()
            before = text[max(0, m.start() - 160):m.start()].rstrip().split()
            if not before or not inner:
                continue
            if len(inner.split()) <= 2 and len(inner) <= 10:
                sf, cand = inner, " ".join(before[-min(len(inner) + 5, len(inner) * 2):])
            else:
                sf, cand = before[-1].strip("([{,;:"), inner
            if not (2 <= len(sf) <= 10 and any(c.isalpha() for c in sf) and sf[0].isalnum()):
                continue
            lf = long_form(sf, cand)
            if lf and len(key(lf)) > len(key(sf)) and len(lf.split()) <= min(len(sf) + 5, len(sf) * 2) and key(sf) not in {key(w) for w in lf.split()}:
                pairs[(lf.strip(" ,;:"), sf)] += 1
    return pairs


def abbrev_groups(pairs, min_count=1, max_size=6):
    """Union long and short forms into concepts, most frequent pairs first, never growing a group past max_size keys."""
    parent, members, shape = {}, {}, {}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    bykey = Counter()
    for (lf, sf), n in pairs.items():
        bykey[(key(lf), key(sf))] += n
        for s in (lf, sf):
            shape.setdefault(key(s), Counter())[s] += n
    for (a, b), n in bykey.most_common():
        if n < min_count:
            break
        for x in (a, b):
            if x not in parent:
                parent[x] = x; members[x] = {x}
        ra, rb = find(a), find(b)
        if ra != rb and len(members[ra]) + len(members[rb]) <= max_size:
            parent[rb] = ra; members[ra] |= members.pop(rb)
    return [[shape[k].most_common(1)[0][0] for k in sorted(ms, key=len)] for ms in members.values() if len(ms) > 1]


def content_words(docs, tok, min_df):
    """Single-token words of the corpus that can be the far end of a link: alphabetic, 4+ letters, not rare, not everywhere."""
    vocab = tok.get_vocab(); df = Counter()
    for text in docs:
        df.update({w.lower() for w in WORD.findall(text)})
    return sorted(w for w, n in df.items() if w in vocab and w.isalpha() and len(w) >= 4 and min_df <= n <= 0.2 * len(docs))


def units_per_sentence(docs, matcher, n_terms, words):
    """Rows = sentences, columns = term concepts then content words; 1 where the sentence holds the unit."""
    widx = {w: i for i, w in enumerate(words)}
    rows, cols, r = [], [], 0
    for text in docs:
        for sent in SENT.split(text):
            ids = {cid for _, _, cid in matcher.spans(sent)} | {n_terms + widx[w.lower()] for w in WORD.findall(sent) if w.lower() in widx}
            rows += [r] * len(ids); cols += list(ids); r += 1
    return csr_matrix((np.ones(len(rows), np.float32), (rows, cols)), shape=(r, n_terms + len(words)))


def ppmi(X):
    co = (X.T @ X).tocoo(); n = X.shape[0]; f = np.asarray(X.sum(0)).ravel()
    keep = (co.row != co.col) & (co.data >= 3)
    r, c, v = co.row[keep], co.col[keep], co.data[keep]
    p = np.log(v * n / (f[r] * f[c]))
    return csr_matrix((np.maximum(p, 0), (r, c)), shape=co.shape)


def top_edges(rows_of, n_terms, names, floor, block=1000):
    """For each term, its K best partners above floor, as edges in both directions. rows_of(a, b) gives rows a..b dense."""
    edges = []
    for a in range(0, n_terms, block):
        S = np.asarray(rows_of(a, min(a + block, n_terms)))
        for i in range(S.shape[0]):
            S[i, a + i] = -1
            for j in np.argsort(-S[i])[:K_NEIGHBOURS]:
                if S[i, j] < floor:
                    break
                b = int(j) if j < n_terms else "t:" + names[j - n_terms]
                edges += [[a + i, b, round(float(S[i, j]), 4)], [b, a + i, round(float(S[i, j]), 4)]]
    return edges


def unit(E):
    E = np.asarray(E, np.float32)
    return E / np.maximum(np.linalg.norm(E, axis=1, keepdims=True), 1e-9)


def ettin_vectors(strings):
    sys.path.insert(0, str(ROOT / "embed-lora-creator" / "run"))
    from model import Embedder, Package, embed, encode
    pkg = Package(ROOT / "embed-lora-creator" / "out" / "e17c-t4-w8L63"); tok = pkg.tokenizer()
    return embed(Embedder(pkg, rank=0), [encode(tok, s) for s in strings]).numpy()


def main(name):
    ds = load_set(name); docs = ds["docs"]; stock = load_shimmer(); tok = stock.tokenizer; min_df = MIN_DF[name]
    terms = mine_terms(docs, tok, min_df)
    concepts = [[s] for s, _ in terms]
    save_overlay(name, "terms", {"concepts": concepts, "edges": [], "df": [n for _, n in terms]})
    pairs = mine_abbrev(docs)
    for mc in (1, 2):
        save_overlay(name, f"abbrev{mc}", {"concepts": abbrev_groups(pairs, mc), "edges": []})

    matcher = Matcher(concepts, tok.get_vocab()); n = len(concepts); words = content_words(docs, tok, min_df)
    P = ppmi(units_per_sentence(docs, matcher, n, words))
    rowmax = np.maximum(P.max(axis=1).toarray().ravel(), 1e-9)
    P1 = csr_matrix(P.multiply(1 / rowmax[:, None]))
    save_overlay(name, "cooc1", {"concepts": concepts, "edges": top_edges(lambda a, b: P1[a:b].toarray(), n, words, 0.3)})
    norms = np.sqrt(np.asarray(P.multiply(P).sum(1)).ravel()); Pn = csr_matrix(P.multiply(1 / np.maximum(norms, 1e-9)[:, None]))
    save_overlay(name, "cooc2", {"concepts": concepts, "edges": top_edges(lambda a, b: (Pn[a:b] @ Pn.T).toarray(), n, words, 0.2)})

    strings = [c[0] for c in concepts] + words
    from model2vec import StaticModel
    for source, E in (("blink", StaticModel.from_pretrained("minishlab/blink-8M").encode(strings)), ("ettin", ettin_vectors(strings))):
        U = unit(E)
        save_overlay(name, source, {"concepts": concepts, "edges": top_edges(lambda a, b, U=U: U[a:b] @ U.T, n, words, 0.4)})


if __name__ == "__main__":
    main(sys.argv[1])
