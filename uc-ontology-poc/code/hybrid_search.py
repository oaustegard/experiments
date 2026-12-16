"""Hybrid search over the ontology's pages and snippets, as a replacement ranker.

Indexes the server's own pages and snippets (data/uc_dump.json from dump_uc.py),
so every result carries the pages/<id> or snippets/<id> name the server's
ontology_get_asset_info accepts. Three signals, fused per query:

  lexical  BM25 with English stemming and stop words, terms OR-ed (a document
           need not hold every term). Names with -, _ or . are indexed whole and
           as parts. The head field (title, synonyms, description) and the body
           are separate indexes; head scores are multiplied by `head`.
  dense    MongoDB/mdbr-leaf-ir (23M parameters, 768-d) cosine between the query
           and the document's head plus the start of its body.
  prior    `page_boost` added to every published page, so a curated definition
           outranks a snippet that only shares its words.

Fusion is a weighted sum of per-query z-scores (`alpha` on dense, 1 - alpha on
lexical), or weighted RRF. Parameters were chosen on the dev half of
eval/results/search_recall.json; see eval/search_compare.py.

    from hybrid_search import HybridIndex
    idx = HybridIndex.load()            # builds and caches vectors on first use
    idx.search("timestamp timezone", k=5)
"""
from __future__ import annotations

import ast
import hashlib
import json
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

import bm25s
import numpy as np
import Stemmer

ROOT = Path(__file__).resolve().parent.parent
DUMP = ROOT / "data" / "uc_dump.json"
CACHE = ROOT / "data" / "cache"
MODEL = "MongoDB/mdbr-leaf-ir"
BODY_CHARS = 1500

# The defaults are the dev-set winners (eval/search_compare.py).
DEFAULTS = {"alpha": 0.7, "head": 1.0, "page_boost": 2.0, "fusion": "z"}

STOP = set(bm25s.stopwords.STOPWORDS_EN) if hasattr(bm25s, "stopwords") else set()
_stem = Stemmer.Stemmer("english")
WORD = re.compile(r"[a-z0-9]+(?:[-_.][a-z0-9]+)*")


def tokens(text: str) -> list[str]:
    text = unicodedata.normalize("NFKC", text or "").lower()
    out = []
    for w in WORD.findall(text):
        parts = re.split(r"[-_.]", w)
        if len(parts) > 1:
            out.append(w.replace(".", "_"))
        out += [p for p in parts if p and p not in STOP]
    return _stem.stemWords(out)


def _list(v) -> list[str]:
    if isinstance(v, list):
        return [str(x) for x in v]
    if not v:
        return []
    try:
        x = ast.literal_eval(v)
        return [str(y) for y in x] if isinstance(x, (list, tuple)) else [str(v)]
    except (ValueError, SyntaxError):
        return [str(v)]


@dataclass
class Doc:
    id: str
    kind: str            # page | snippet
    title: str
    synonyms: list[str]
    description: str
    body: str
    domains: list[str] = field(default_factory=list)
    page_type: str = ""

    @property
    def head(self) -> str:
        return " \n".join([self.title, ", ".join(self.synonyms), self.description])

    @property
    def dense_text(self) -> str:
        return f"{self.head}\n{self.body[:BODY_CHARS]}"


def load_docs(dump: Path = DUMP) -> list[Doc]:
    d = json.loads(dump.read_text())
    docs = []
    for p in d["pages"]:
        if p.get("state") != "PUBLISHED":
            continue
        docs.append(Doc(p["name"], "page", p.get("display_name", ""), _list(p.get("synonyms")),
                        p.get("description") or "", p.get("body") or "",
                        [p.get("domain", "")], p.get("page_type", "")))
    for s in d["snippets"]:
        docs.append(Doc(s["name"], "snippet", s.get("display_name", ""),
                        _list(s.get("synonyms")), "", s.get("body") or "",
                        _list(s.get("domains"))))
    return docs


def _z(x: np.ndarray) -> np.ndarray:
    sd = x.std()
    return (x - x.mean()) / sd if sd > 0 else np.zeros_like(x)


class HybridIndex:
    def __init__(self, docs: list[Doc], vectors: np.ndarray, model):
        self.docs = docs
        self.vectors = vectors
        self.model = model
        self.is_page = np.array([d.kind == "page" for d in docs], dtype=np.float32)
        self.bm_head = bm25s.BM25()
        self.bm_head.index([tokens(d.head) or [""] for d in docs], show_progress=False)
        self.bm_body = bm25s.BM25()
        self.bm_body.index([tokens(d.body) or [""] for d in docs], show_progress=False)

    @classmethod
    def load(cls, dump: Path = DUMP, model_name: str = MODEL) -> "HybridIndex":
        from sentence_transformers import SentenceTransformer

        docs = load_docs(dump)
        model = SentenceTransformer(model_name, device="cpu")
        texts = [d.dense_text for d in docs]
        key = hashlib.sha256((model_name + "\x00".join(texts)).encode()).hexdigest()[:16]
        CACHE.mkdir(parents=True, exist_ok=True)
        path = CACHE / f"vectors-{key}.npy"
        if path.exists():
            vecs = np.load(path)
        else:
            vecs = model.encode(texts, batch_size=32, normalize_embeddings=True,
                                prompt_name="document", show_progress_bar=False).astype(np.float32)
            np.save(path, vecs)
        return cls(docs, vecs, model)

    def _lex(self, bm: bm25s.BM25, q: list[str]) -> np.ndarray:
        known = [t for t in q if t in bm.vocab_dict]
        if not known:
            return np.zeros(len(self.docs), dtype=np.float32)
        return bm.get_scores(known).astype(np.float32)

    def signals(self, query: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        q = tokens(query)
        head, body = self._lex(self.bm_head, q), self._lex(self.bm_body, q)
        qv = self.model.encode([query], prompt_name="query", normalize_embeddings=True,
                               show_progress_bar=False)[0]
        return head, body, self.vectors @ qv

    def fuse(self, head, body, dense, *, alpha, head_w, page_boost, fusion) -> np.ndarray:
        lex = head_w * head + body
        if fusion == "rrf":
            def rr(x):
                r = np.empty(len(x)); r[np.argsort(-x)] = np.arange(1, len(x) + 1)
                return 1.0 / (60 + r)
            s = (1 - alpha) * rr(lex) * (lex > 0) + alpha * rr(dense)
            return s * 60 + page_boost * self.is_page / 10
        return (1 - alpha) * _z(lex) + alpha * _z(dense) + page_boost * self.is_page

    def search(self, query: str, k: int = 10, **params) -> list[tuple[Doc, float]]:
        p = {**DEFAULTS, **params}
        s = self.fuse(*self.signals(query), alpha=p["alpha"], head_w=p["head"],
                      page_boost=p["page_boost"], fusion=p["fusion"])
        top = np.argsort(-s)[:k]
        return [(self.docs[i], float(s[i])) for i in top]
