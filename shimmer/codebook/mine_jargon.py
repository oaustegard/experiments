"""Experiment 3, step 1: mine fragmented whole words (df >= 5 documents) from the site corpus and write jargon.json.

Recipe: ARCHITECTURE section 3 "How a new row is built". A word is a candidate when the stock WordPiece splits it into
two or more pieces, it occurs in >= 5 documents, it is alphabetic (>=3 letters), and it is not an inflection of a
word that is itself one token (embeddings = embedding + s stays fragmented on purpose). Aliases are curated below
plus every candidate pair found by a rule (see ALIASES), restricted to canonical words that exist in the output.
"""
import gzip
import json
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_codebook as bc  # noqa: E402

CORPUS = "/tmp/claude-0/s/871167151740/scratchpad/site-search/corpus.jsonl.gz"
SUFFIX = ["s", "es", "ed", "d", "ing", "er", "ers", "ly", "ion", "ions", "ation"]
# surface -> canonical. Only used when the canonical word is a mined jargon row or an in-vocabulary token.
ALIASES = [("bsky", "bluesky"), ("bsky.app", "bluesky"), ("at protocol", "atproto"), ("at proto", "atproto"),
           ("atprotocol", "atproto"), ("claude code", "claudecode"), ("model2vec", "model2vec"),
           ("web gpu", "webgpu"), ("web assembly", "wasm"), ("webassembly", "wasm"),
           ("github pages", "ghpages"), ("tree sitter", "treesitter"), ("tree-sitter", "treesitter"),
           ("sparse up", "sparseup"), ("blink 8m", "blink-8m"), ("jetstream", "jetstream"),
           ("llms", "llm"), ("repos", "repo"), ("repositories", "repo"), ("repository", "repo")]


def main():
    m = bc.load_stock()
    tk = m.tokenizer
    vocab = tk.get_vocab()
    norm, pre = tk.normalizer, tk.pre_tokenizer
    df = Counter()
    for line in gzip.open(CORPUS, "rt"):
        r = json.loads(line)
        words = {w for w, _ in pre.pre_tokenize_str(norm.normalize_str(r["title"] + " " + r["text"]))}
        df.update(words)  # per chunk; per-document df is computed below
    # per-document df
    docs = {}
    for line in gzip.open(CORPUS, "rt"):
        r = json.loads(line)
        docs.setdefault(r["doc_id"], set()).update(w for w, _ in pre.pre_tokenize_str(norm.normalize_str(r["title"] + " " + r["text"])))
    ddf = Counter(w for ws in docs.values() for w in ws)
    cands = []
    for w, n in ddf.items():
        if n < 5 or not re.fullmatch(r"[a-z]{3,}", w) or w in vocab:
            continue
        if len(tk.encode(w, add_special_tokens=False).ids) < 2:
            continue
        infl = any(w.endswith(s) and (w[: -len(s)] in vocab or (s in ("ed", "ing", "es") and w[: -len(s)] + "e" in vocab))
                   for s in SUFFIX if len(w) > len(s) + 2)
        if infl:
            continue
        cands.append((w, n))
    cands.sort(key=lambda p: -p[1])
    words = [w for w, _ in cands]
    wset = set(words)
    # curated aliases, kept only when the target has a row (mined) or is a single token already
    aliases = [[s, t] for s, t in ALIASES if s != t and (t in wset or t in vocab) and (" " in s or "." in s or s in wset or s in ddf)]
    # data-driven aliases: a spaced bigram "a b" (>= 2 documents) whose concatenation is a mined word
    bi = Counter()
    for line in gzip.open(CORPUS, "rt"):
        r = json.loads(line)
        ws = [w for w, _ in pre.pre_tokenize_str(norm.normalize_str(r["title"] + " " + r["text"]))]
        bi.update(set(zip(ws, ws[1:])))
    have = {s for s, _ in aliases}
    for (x, y), n in bi.items():
        if n >= 3 and x + y in wset and len(x) >= 3 and len(y) >= 3 and f"{x} {y}" not in have and x.isalpha() and y.isalpha():
            aliases.append([f"{x} {y}", x + y]); have.add(f"{x} {y}")
    json.dump({"words": words, "aliases": aliases, "df": dict(cands)}, open(HERE / "jargon.json", "w"), indent=0)
    print(len(words), "words;", len(aliases), "aliases;", "top:", cands[:40])


if __name__ == "__main__":
    main()
