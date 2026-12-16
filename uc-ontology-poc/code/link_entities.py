"""Entity linker for the ontology build: a gazetteer plus GLiNER spans.

Replaces the string heuristics in build_tables.py (memory_mentions, post_mentions,
experiment_mentions). Entities are the rows of muninn.code.repos, muninn.code.skills,
muninn.research.experiments and muninn.reading.papers.

    python3 scripts/link_entities.py spans    # GLiNER over every text, cached (long; run in the background)
    python3 scripts/link_entities.py link     # gazetteer + spans -> data/entities/links.jsonl, unlinked_terms.json
    python3 scripts/link_entities.py link --params file.json --emit-tables
    python3 eval/ner_eval.py [--report-only]  # gold annotation, tuning and the old-vs-new table

How a link is made
  1. Gazetteer. Every entity has aliases: its slug or name, the display titles of experiments
     (README H1, index heading; a title that names two experiments is dropped), and separator
     variants: kokoro-demo = kokoro_demo = "kokoro demo". Text is tokenised on letters and
     digits and matched on token boundaries, longest match first. A name inside a longer
     identifier (remex inside remex-mojo or specter3-remex) is not a match. arXiv ids are matched
     by pattern against the papers table. A memory's tags that equal an alias (or alias-repo)
     link directly.
  2. Ambiguous aliases. An alias is ambiguous when it is one common English word (one piece in
     the Ettin vocabulary, or on a short curated list: perch, atlas, gating, ...), is three
     characters or fewer, is a lowercase identifier written in capitals in the text (BM25, LLM),
     or is on a short list of names shared with a well-known outside thing (claude-code).
     An ambiguous match starts at 0 and must collect context evidence to reach `accept`:
         backticks +0.7, path-like (dir/, file.py) +0.6, followed by a git sha or #number or
         "(" +0.6, a cue word of the entity's kind nearby (repo, skill, experiment, library...)
         +0.5, a GLiNER span over it with a software-like label above span_ctx_min +0.5,
         capitalised mid-sentence or a Title Case phrase +0.3, quoted +0.3.
     A spaced variant of a distinctive name (Kokoro demo) starts at `variant_base`; a plain match
     of a distinctive name starts at 1.0 and is always accepted.
  3. GLiNER spans are linked by normalised string (case, separators and possessives removed),
     then by fuzzy match (difflib ratio against non-ambiguous aliases of nearly the same length).
  4. A span that links to nothing is counted into unlinked_terms.json: a candidate page.

The five numbers in Params are tuned by eval/ner_eval.py on half of the annotated sample. The
bonus weights above are fixed by design.
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import os
import random
import re
import sys
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field, asdict
from pathlib import Path

for _v in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(_v, "2")

ROOT = Path(__file__).resolve().parent.parent
CORPUS = ROOT / "corpus"
TABLES = ROOT / "data" / "tables"
OUT = ROOT / "data" / "entities"
CACHE = ROOT / "data" / "cache"

MODEL = "knowledgator/gliner-bi-base-v2.0"
LABELS = ["software project", "AI model", "research paper", "dataset", "organization",
          "product", "person", "programming tool", "technical concept"]
CACHE_THRESHOLD = 0.3     # spans below this are not kept; the linker filters higher
CHUNK_CHARS = 1600
KINDS = ("repository", "skill", "experiment", "paper")
ARXIV_ID = re.compile(r"(?<![\d.])(\d{4}\.\d{4,5})(?:v\d+)?(?![\d])")
ARXIV_CTX = re.compile(r"arxiv", re.I)


# ------------------------------------------------------------------ texts

def load_texts() -> dict[str, dict]:
    """key -> {key, type, id, text, tags}. Types: memory, blog, experiment."""
    texts = {}
    for line in (CORPUS / "memories.jsonl").open():
        m = json.loads(line)
        texts[f"memory:{m['id']}"] = {"type": "memory", "id": m["id"], "text": m["summary"],
                                      "tags": m.get("tags") or []}
    for p in sorted((CORPUS / "blog").glob("*.md")):
        texts[f"blog:{p.stem}"] = {"type": "blog", "id": p.stem, "text": p.read_text(), "tags": []}
    for p in sorted((CORPUS / "experiments").glob("*.md")):
        texts[f"experiment:{p.stem}"] = {"type": "experiment", "id": p.stem, "text": p.read_text(),
                                         "tags": []}
    for k, v in texts.items():
        v["key"] = k
    return texts


def eval_sample(texts: dict[str, dict]) -> dict[str, list[str]]:
    """The fixed evaluation sample: seed 7, one fresh generator per group."""
    out = {}
    for kind, n in (("memory", 100), ("blog", 30), ("experiment", 30)):
        keys = sorted(k for k, v in texts.items() if v["type"] == kind)
        out[kind] = random.Random(7).sample(keys, min(n, len(keys)))
    return out


# ------------------------------------------------------------------ GLiNER spans (cached)

def chunk_text(text: str, maxc: int = CHUNK_CHARS) -> list[tuple[int, str]]:
    """Split at paragraph / line / sentence / space boundaries; returns (offset, chunk)."""
    out, pos, n = [], 0, len(text)
    while pos < n:
        end = min(n, pos + maxc)
        if end < n:
            half = pos + maxc // 2
            cut = text.rfind("\n", half, end)
            if cut == -1:
                cut = text.rfind(". ", half, end)
            if cut == -1:
                cut = text.rfind(" ", half, end)
            end = cut + 1 if cut != -1 else end
        piece = text[pos:end]
        if piece.strip():
            out.append((pos, piece))
        pos = end
    return out


def spans_cache_path() -> Path:
    sig = json.dumps([MODEL, LABELS, CACHE_THRESHOLD, CHUNK_CHARS])
    return CACHE / f"gliner-spans-{hashlib.sha1(sig.encode()).hexdigest()[:10]}.jsonl"


def load_span_cache() -> dict[str, list[list]]:
    path, cache = spans_cache_path(), {}
    if path.exists():
        for line in path.open():
            try:
                rec = json.loads(line)
            except ValueError:
                continue  # a partial last line from an interrupted run
            cache[rec["key"]] = rec["spans"]
    return cache


def run_spans(limit: int | None = None) -> None:
    import torch
    torch.set_num_threads(2)
    from gliner import GLiNER

    texts = load_texts()
    sample = eval_sample(texts)
    first = [k for kind in ("memory", "blog", "experiment") for k in sample[kind]]
    order = first + [k for k in texts if k not in set(first)]
    cache = load_span_cache()
    todo = [k for k in order if k not in cache]
    if limit:
        todo = todo[:limit]
    print(f"{len(cache)} cached, {len(todo)} to do", flush=True)
    if not todo:
        return
    model = GLiNER.from_pretrained(MODEL)
    CACHE.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    with spans_cache_path().open("a") as fh:
        for i, key in enumerate(todo, 1):
            spans = []
            for off, piece in chunk_text(texts[key]["text"]):
                for s in model.predict_entities(piece, LABELS, threshold=CACHE_THRESHOLD):
                    spans.append([off + s["start"], off + s["end"], s["text"], s["label"],
                                  round(float(s["score"]), 4)])
            fh.write(json.dumps({"key": key, "spans": spans}) + "\n")
            fh.flush()
            if i % 25 == 0 or i == len(todo):
                el = time.time() - t0
                print(f"{i}/{len(todo)} {el:.0f}s eta {el / i * (len(todo) - i):.0f}s", flush=True)


# ------------------------------------------------------------------ vocabulary test

_TOK = None


def _tokenizer():
    global _TOK
    if _TOK is None:
        try:
            from transformers import AutoTokenizer
            _TOK = AutoTokenizer.from_pretrained("jhu-clsp/ettin-encoder-150m", local_files_only=True)
        except Exception:  # noqa: BLE001 - fall back to the tiny list below
            _TOK = False
    return _TOK or None


_FALLBACK_COMMON = {"perch", "atlas", "docs", "stash", "scram", "codex", "reviews",
                    "experiments", "sounding", "regulator", "discrepancy", "challenging",
                    "charting", "configuring", "featuring", "flowing", "gating", "iterating",
                    "remembering", "scoop", "plumb", "bloom"}
# ordinary English words the vocabulary test misses (they split into two pieces)
COMMON_EXTRA = {"charting", "configuring", "gating", "iterating", "stash", "scram", "perch",
                "atlas", "lexical"}
# The public copy drops one private repository's name from both sets above.
_common_cache: dict[str, bool] = {}


def is_common(word: str) -> bool:
    """True if `word` is a common English word: one piece in the Ettin (ModernBERT) vocabulary.
    A name like 'perch', 'atlas' or 'gating' is one piece; 'remex', 'kokoro', 'zeitgeist' are not."""
    w = word.lower()
    if w not in _common_cache:
        tok = _tokenizer()
        _common_cache[w] = ((len(tok.tokenize(" " + w)) == 1) if tok else (w in _FALLBACK_COMMON)) \
            or w in COMMON_EXTRA
    return _common_cache[w]


def is_ordinary_word(word: str) -> bool:
    """Wider than is_common: also a plural / -ed / -ing form of a vocabulary word (for noise
    filtering of GLiNER spans, where an unseen inflection should not be a candidate page)."""
    w = word.lower()
    if is_common(w):
        return True
    for suf in ("ing", "ed", "es", "s"):
        if w.endswith(suf) and len(w) - len(suf) >= 4:
            st = w[:-len(suf)]
            for cand in (st, st + "e", st[:-1] if st[-1] == st[-2] else st):
                if is_common(cand):
                    return True
    return False


# ------------------------------------------------------------------ gazetteer

TOKEN = re.compile(r"[A-Za-z0-9]+")
GAP_PLAIN = re.compile(r"[-_ \u00a0]")
GAP_TITLE = re.compile(r"[-_ \u00a0:,\u2014\u2013.]{1,3}")
FILE_EXT = re.compile(r"\.(?:py|md|json|jsonl|js|mjs|ts|sh|html|txt|toml|ya?ml|mojo|wgsl|css|mp4|png|svg|wasm|ipynb)\b")


# names that are also a well-known outside thing: oaustegard/claude-code is not the Claude Code CLI
CURATED_AMBIGUOUS = {("claude", "code")}
# names the old heuristic stoplisted because they also read as ordinary words or a vendor's product
FORCED_AMBIGUOUS = {"codex", "experiments", "reviews", "plumb", "scoop", "bookmarklets", "regulator"}


@dataclass
class Alias:
    tokens: tuple
    kinds: set = field(default_factory=set)        # 'slug' | 'title'
    forms: set = field(default_factory=set)        # exact lowercase surface forms of slugs
    orig: set = field(default_factory=set)         # the slugs as written (case kept)
    seps: tuple = ()                               # separators of the slug form (for '.' names)
    entities: set = field(default_factory=set)     # {(entity_type, entity_id)}
    ambiguous: bool = False
    distinctive: bool = True


class Gazetteer:
    def __init__(self) -> None:
        self.aliases: dict[tuple, Alias] = {}
        self.prefixes: set[tuple] = set()
        self.firsts: set[str] = set()
        self.maxn = 1
        self.entities: dict[tuple, dict] = {}      # (type, id) -> {'aliases': [...]}
        self.papers: set[str] = set()
        self.by_key: dict[str, list[tuple]] = defaultdict(list)   # alnum key -> entities
        self.fuzzy_keys: list[str] = []
        self._tri: dict[str, set] = defaultdict(set)

    def add(self, etype: str, eid: str, surface: str, kind: str) -> None:
        toks = tuple(t.lower() for t in TOKEN.findall(surface))
        if not toks:
            return
        a = self.aliases.get(toks)
        if a is None:
            a = self.aliases[toks] = Alias(tokens=toks)
        a.kinds.add(kind)
        a.entities.add((etype, eid))
        if kind == "slug":
            a.forms.add(surface.lower())
            a.orig.add(surface)
            a.seps = tuple(re.findall(r"[^A-Za-z0-9]+", surface))
        self.entities.setdefault((etype, eid), {"aliases": set()})["aliases"].add(surface)


def _read(name: str) -> list[dict]:
    import pyarrow.parquet as pq
    return pq.read_table(TABLES / f"{name}.parquet").to_pylist()


def experiment_titles() -> dict[str, set[str]]:
    """slug -> display titles: the README H1 and the experiments-index '### `slug/` — title' heading."""
    titles: dict[str, set[str]] = defaultdict(set)
    for p in (CORPUS / "experiments").glob("*.md"):
        first = p.read_text().split("\n", 1)[0]
        if first.startswith("# "):
            titles[p.stem].add(first[2:].strip())
    for line in (CORPUS / "experiments-index.md").read_text().splitlines():
        m = re.match(r"###\s+(.*?)\s+[—–-]\s+(.*)$", line)
        if m:
            for s in re.findall(r"`([^`/]+)/?`", m.group(1)):
                titles[s].add(m.group(2).strip())
    return titles


def title_aliases(slug: str, title: str) -> list[str]:
    t = title.strip().strip("#").strip()
    for sep in (" — ", " – ", " - "):
        if t.lower().startswith(slug.lower() + sep):
            t = t[len(slug) + len(sep):]
    t = t.rstrip(" ?!.")
    out = [t]
    head = re.split(r"\s+[—–]\s+|:\s", t, maxsplit=1)[0].strip()
    if head and head != t:
        out.append(head)
    return out


def build_gazetteer() -> Gazetteer:
    g = Gazetteer()
    for r in _read("muninn.code.repos"):
        g.add("repository", r["name"], r["name"], "slug")
    for r in _read("muninn.code.skills"):
        g.add("skill", r["name"], r["name"], "slug")
    exps = [r["slug"] for r in _read("muninn.research.experiments")]
    for s in exps:
        g.add("experiment", s, s, "slug")
    for r in _read("muninn.reading.papers"):
        g.papers.add(r["arxiv_id"])
        g.entities[("paper", r["arxiv_id"])] = {"aliases": {r["arxiv_id"]}}
    # display titles: only when they identify exactly one experiment and are not another entity's slug
    titles = experiment_titles()
    slug_keys = set(g.aliases)
    tmp: dict[tuple, set] = defaultdict(set)
    surf: dict[tuple, str] = {}
    for s in exps:
        for title in titles.get(s, ()):
            for alias in title_aliases(s, title):
                toks = tuple(t.lower() for t in TOKEN.findall(alias))
                if not toks or len(toks) > 10 or toks in slug_keys:
                    continue
                if len(toks) == 1 and (is_common(toks[0]) or len(toks[0]) < 5):
                    continue
                tmp[toks].add(s)
                surf[toks] = alias
    for toks, owners in tmp.items():
        if len(owners) == 1:
            g.add("experiment", next(iter(owners)), surf[toks], "title")
    # ambiguity: one short or common word
    for toks, a in g.aliases.items():
        a.distinctive = any(not is_common(t) and len(t) > 3 for t in toks)
        a.ambiguous = len(toks) == 1 and (len(toks[0]) <= 3 or is_common(toks[0])
                                          or toks[0] in FORCED_AMBIGUOUS)
        a.ambiguous = a.ambiguous or toks in CURATED_AMBIGUOUS
        g.maxn = max(g.maxn, len(toks))
        g.firsts.add(toks[0])
        for i in range(1, len(toks)):
            g.prefixes.add(toks[:i])
        for (et, eid) in a.entities:
            key = "".join(toks)
            g.by_key[key].append((et, eid))
    g.fuzzy_keys = [k for k, ents in g.by_key.items() if len(k) >= 6 and not _key_ambiguous(g, k)]
    for k in g.fuzzy_keys:
        for i in range(len(k) - 2):
            g._tri[k[i:i + 3]].add(k)
    return g


def _key_ambiguous(g: Gazetteer, key: str) -> bool:
    return any(a.ambiguous for a in g.aliases.values() if "".join(a.tokens) == key)


def norm_key(s: str) -> str:
    s = re.sub(r"['’]s$", "", s.strip())
    return re.sub(r"[^a-z0-9]+", "", s.lower())


_fuzzy_cache: dict[str, tuple] = {}


def fuzzy_lookup(g: Gazetteer, key: str) -> tuple:
    """Best (similarity, alnum alias key) for a span key against non-ambiguous aliases, or (0, None)."""
    if key in _fuzzy_cache:
        return _fuzzy_cache[key]
    best = (0.0, None)
    if len(key) >= 6:
        cands: Counter = Counter()
        for i in range(len(key) - 2):
            for k in g._tri.get(key[i:i + 3], ()):
                cands[k] += 1
        for k, shared in cands.most_common(40):
            if shared < 2 or abs(len(k) - len(key)) > max(1, len(key) // 8):
                continue
            r = difflib.SequenceMatcher(None, key, k).ratio()
            if r > best[0]:
                best = (r, k)
    _fuzzy_cache[key] = best
    return best


# ------------------------------------------------------------------ candidates

SW_LABELS = {"software project", "AI model", "product", "programming tool", "dataset",
             "research paper"}
SMALL_WORDS = {"to", "of", "the", "and", "in", "on", "for", "a", "an", "with", "vs"}
REF_AFTER = re.compile(r"\s*[#@(]?\s*(?:#\d+|(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,10}\b)")
CUES = {
    "repository": re.compile(r"\b(?:repos?|repositor(?:y|ies)|github\.com|clone[ds]?|forks?|pip install|npm|package|library)\b|oaustegard/", re.I),
    "skill": re.compile(r"\bskills?\b|SKILL\.md|/mnt/skills|\b(?:library|module|gate|tool)\b", re.I),
    "experiment": re.compile(r"\bexperiments?\b|RESULTS\.md|README|experiments/|\bdemo\b", re.I),
    "paper": re.compile(r"\bpaper\b|arxiv", re.I),
}


@dataclass
class Params:
    accept: float = 1.0          # accept a gazetteer match when base + context bonus reaches this
    variant_base: float = 0.8    # base score of a spaced variant (kokoro demo) of a distinctive alias
    span_ctx_min: float = 0.5    # GLiNER score for a software-like span to count as context
    span_link_min: float = 0.5   # GLiNER score for a span to be linked by string match
    fuzzy_min: float = 0.95      # similarity for a fuzzy link (above 1 turns fuzzy linking off)


# bonus weights: fixed by design, not tuned
W_BACKTICK, W_QUOTE, W_PATH, W_REF, W_CUE, W_CAPS, W_GLINER = 0.7, 0.3, 0.6, 0.6, 0.5, 0.3, 0.5


def find_matches(text: str, g: Gazetteer) -> list[dict]:
    toks = [(m.group().lower(), m.start(), m.end()) for m in TOKEN.finditer(text)]
    out = []
    n = len(toks)
    for i in range(n):
        if toks[i][0] not in g.firsts:
            continue
        key: tuple = ()
        for j in range(i, min(n, i + g.maxn)):
            if j > i:
                gap = text[toks[j - 1][2]:toks[j][1]]
                if not GAP_TITLE.fullmatch(gap):
                    break
            key = key + (toks[j][0],)
            a = g.aliases.get(key)
            if a is not None:
                m = _validate(text, toks, i, j, a)
                if m:
                    out.append(m)
            if key not in g.prefixes:
                break
    # longest match wins where spans overlap (the same span may carry several entities)
    out.sort(key=lambda m: (-(m["end"] - m["start"]), m["start"]))
    kept: list[dict] = []
    for m in out:
        if any(m["start"] < k["end"] and k["start"] < m["end"] and
               (m["start"], m["end"]) != (k["start"], k["end"]) for k in kept):
            continue
        kept.append(m)
    return sorted(kept, key=lambda m: m["start"])


def _validate(text: str, toks: list, i: int, j: int, a: Alias) -> dict | None:
    s, e = toks[i][1], toks[j][2]
    left = text[s - 1] if s else ""
    if left and (left.isalnum() or left in "_-"):
        return None
    if left == "." and s >= 2 and text[s - 2].isalnum():
        return None
    nxt = text[e] if e < len(text) else ""
    if nxt and (nxt.isalnum() or nxt in "_-"):
        return None
    if nxt == "." and e + 1 < len(text) and text[e + 1].isalnum() and not FILE_EXT.match(text, e):
        return None
    gaps = [text[toks[k][2]:toks[k + 1][1]] for k in range(i, j)]
    slug = "slug" in a.kinds
    if slug:
        want = a.seps
        for k, gp in enumerate(gaps):
            if not (GAP_PLAIN.fullmatch(gp) or (k < len(want) and gp == want[k])):
                if "title" not in a.kinds:
                    return None
    surface = text[s:e]
    if "owner" in a.kinds or (a.tokens == ("oaustegard",) and nxt == "/"):
        return None
    exact = surface.lower() in a.forms
    # a variant that only swaps - and _ (kokoro_demo) is as safe as the slug; one that uses
    # spaces (kokoro demo, Claude Code) is also ordinary prose
    vtype = "exact" if exact else ("swap" if all(gp in ("-", "_") for gp in gaps) else "space")
    return {"start": s, "end": e, "surface": surface, "alias": a, "exact": exact,
            "vtype": vtype, "n": j - i + 1}


def window_cues(text: str, m: dict, etype: str) -> bool:
    w = text[max(0, m["start"] - 50):m["start"]] + " " + text[m["end"]:m["end"] + 50]
    return bool(CUES[etype].search(w))


def features(text: str, m: dict, etype: str, spans: list) -> dict:
    s, e = m["start"], m["end"]
    left = text[s - 1] if s else ""
    right = text[e] if e < len(text) else ""
    f = {
        "backtick": left == "`" and right == "`",
        "quote": left in "\"'“‘" and right in "\"'”’",
        "path": left == "/" or right == "/" or bool(FILE_EXT.match(text, e)),
        "ref": bool(REF_AFTER.match(text, e)) or right == "(",
        "cue": window_cues(text, m, etype),
    }
    words = re.findall(r"[A-Za-z0-9]+", m["surface"])
    title_case = len(words) >= 2 and all(w[0].isupper() or w.lower() in SMALL_WORDS for w in words)
    f["caps"] = (m["surface"] != m["surface"].lower() and
                 not any(c.isupper() for c in "".join(m["alias"].forms)) and
                 (title_case or bool(re.search(r"[a-z0-9,;(\"'`]\s+$", text[max(0, s - 3):s]))))
    gl = 0.0
    for sp in spans:
        a, b, _, label, score = sp
        ov = min(b, e) - max(a, s)
        if ov > 0 and ov >= 0.5 * min(b - a, e - s) and label in SW_LABELS:
            gl = max(gl, score)
    f["gliner"] = gl
    return f


def arxiv_matches(text: str, g: Gazetteer) -> list[dict]:
    out = []
    for m in ARXIV_ID.finditer(text):
        if m.group(1) in g.papers:
            out.append({"start": m.start(1), "end": m.end(1), "surface": m.group(1),
                        "id": m.group(1)})
    return out


def candidates(rec: dict, spans: list, g: Gazetteer) -> list[dict]:
    """Everything that could link in this text, with the evidence; params decide later."""
    text, c = rec["text"], []
    for m in find_matches(text, g):
        a = m["alias"]
        for (et, eid) in sorted(a.entities):
            f = features(text, m, et, spans)
            if "title" in a.kinds and "slug" not in a.kinds:
                base_kind = "title"
            elif m["vtype"] in ("exact", "swap") or not a.forms:
                base_kind = "exact"
            else:
                base_kind = "variant"
            # a lowercase identifier written in capitals (BM25, LLM) is the generic term
            acronym = (len(a.tokens) == 1 and m["surface"].isupper() and len(m["surface"]) > 1
                       and a.orig and not any(o.isupper() for o in a.orig))
            c.append({"etype": et, "eid": eid, "start": m["start"], "end": m["end"],
                      "surface": m["surface"], "src": "alias", "base_kind": base_kind,
                      "ambiguous": a.ambiguous or acronym, "distinctive": a.distinctive,
                      "ntok": m["n"], "feat": f})
    for m in arxiv_matches(text, g):
        c.append({"etype": "paper", "eid": m["id"], "start": m["start"], "end": m["end"],
                  "surface": m["surface"], "src": "arxiv", "feat": {}})
    tags = {t.lower() for t in rec.get("tags") or []}
    if tags:
        for toks, a in g.aliases.items():
            if "slug" not in a.kinds:
                continue
            for form in a.forms:
                if form in tags or form + "-repo" in tags:
                    for (et, eid) in sorted(a.entities):
                        c.append({"etype": et, "eid": eid, "start": -1, "end": -1,
                                  "surface": form, "src": "tag", "feat": {}})
    # GLiNER spans linked by normalised string, then fuzzy
    seen = set()
    for (a, b, st, label, score) in spans:
        k = norm_key(st)
        if len(k) < 4 or (k, a) in seen:
            continue
        seen.add((k, a))
        for (et, eid) in g.by_key.get(k, ()):
            al = next((x for x in g.aliases.values() if "".join(x.tokens) == k), None)
            c.append({"etype": et, "eid": eid, "start": a, "end": b, "surface": st,
                      "src": "gliner-exact", "span_score": score, "label": label,
                      "ambiguous": bool(al and al.ambiguous), "feat": {}})
        if k not in g.by_key:
            sim, key2 = fuzzy_lookup(g, k)
            if key2 is not None and sim >= 0.8:
                for (et, eid) in g.by_key[key2]:
                    c.append({"etype": et, "eid": eid, "start": a, "end": b, "surface": st,
                              "src": "gliner-fuzzy", "span_score": score, "sim": sim,
                              "label": label, "feat": {}, "matched": key2})
    return c


def accepted(rec: dict, cands: list[dict], p: Params) -> list[tuple]:
    """Every candidate the parameters accept, as (rank, method, candidate). A README's own slug
    is accepted but marked 'self': it is not a link, and its span is not an unlinked term."""
    out = []
    for c in cands:
        et, eid, src = c["etype"], c["eid"], c["src"]
        if src == "tag":
            rank, method = 6, "tag"
        elif src == "arxiv":
            rank, method = 5, "arxiv"
        elif src == "alias":
            f = c["feat"]
            if c["base_kind"] == "title":
                base = 1.0 if c["ntok"] >= 3 else (p.variant_base if c["distinctive"] else 0.2)
            elif c["ambiguous"]:
                base = 0.0
            elif c["base_kind"] == "exact":
                base = 1.0
            else:
                base = p.variant_base if c["distinctive"] else 0.2
            bonus = (W_BACKTICK * f["backtick"] + W_QUOTE * f["quote"] + W_PATH * f["path"]
                     + W_REF * f["ref"] + W_CUE * f["cue"] + W_CAPS * f["caps"]
                     + (W_GLINER if f["gliner"] >= p.span_ctx_min else 0.0))
            if base + bonus < p.accept:
                continue
            rank = 4 if base >= 1.0 else 3
            if c["base_kind"] == "title":
                method = "title"
            elif base >= 1.0:
                method = "alias"
            else:
                method = "alias+context" if c["ambiguous"] else "alias-variant"
        elif src == "gliner-exact":
            if c["span_score"] < p.span_link_min or c["ambiguous"]:
                continue
            rank, method = 2, "gliner-exact"
        else:
            if c["span_score"] < p.span_link_min or c["sim"] < p.fuzzy_min:
                continue
            rank, method = 1, "gliner-fuzzy"
        self_link = rec["type"] == "experiment" and et == "experiment" and eid == rec["id"]
        out.append((rank, "self" if self_link else method, c))
    return out


def decide(rec: dict, cands: list[dict], p: Params) -> list[dict]:
    """One link per (type, id), carrying the strongest evidence."""
    best: dict[tuple, tuple] = {}
    for rank, method, c in accepted(rec, cands, p):
        if method == "self":
            continue
        k = (c["etype"], c["eid"])
        if k not in best or rank > best[k][0]:
            best[k] = (rank, method, c)
    return [{"text_type": rec["type"], "text_id": rec["id"], "entity_type": et, "entity_id": eid,
             "surface": c["surface"], "method": method}
            for (et, eid), (_, method, c) in sorted(best.items())]


def link_text(rec: dict, spans: list, g: Gazetteer, p: Params) -> list[dict]:
    return decide(rec, candidates(rec, spans, g), p)


# ------------------------------------------------------------------ unlinked terms

_STOP_TERMS = {"i", "we", "you", "it", "he", "she", "they", "this", "that", "the", "a", "an"}


def clean_term(s: str) -> str:
    s = s.strip().strip(".,;:!?()[]{}\"'`*_#<>|")
    s = re.sub(r"['’]s$", "", s)
    return re.sub(r"\s+", " ", s)


def covered(rec: dict, cands: list[dict], p: Params) -> list[tuple]:
    return [(c["start"], c["end"]) for _, _, c in accepted(rec, cands, p) if c["start"] >= 0]


def unlinked_terms(per_text: list[tuple], g: Gazetteer, min_score: float = 0.5,
                   min_texts: int = 3, min_count: int = 5) -> list[dict]:
    """per_text: (rec, spans, covered_ranges). Spans that overlap no accepted match, grouped.
    A term that is itself a gazetteer alias is dropped (the entity exists; only the mention was
    rejected as ambiguous). A memory tag equal to the term counts as a text it appears in, and a
    term used as a tag in 20+ memories is kept even when it is an ordinary word (perch)."""
    tagged: dict[str, set] = defaultdict(set)
    for rec, _, _ in per_text:
        for t in rec.get("tags") or []:
            tagged[t.lower()].add(f"{rec['type']}:{rec['id']}")
    agg: dict[str, dict] = {}
    for rec, spans, cov in per_text:
        for (a, b, st, label, score) in spans:
            if score < min_score:
                continue
            if any(min(b, e) - max(a, s) > 0.5 * (b - a) for s, e in cov):
                continue
            term = clean_term(st)
            key = re.sub(r"[-_\s]+", " ", term.lower())   # perch-time = perch time
            if len(key) < 3 or key in _STOP_TERMS or not re.search(r"[a-z]", key):
                continue
            d = agg.setdefault(key, {"forms": Counter(), "labels": Counter(), "n": 0, "score": 0.0,
                                     "texts": {}})
            d["forms"][term] += 1
            d["labels"][label] += score
            d["n"] += 1
            d["score"] += score
            d["texts"].setdefault(f"{rec['type']}:{rec['id']}", 0)
            d["texts"][f"{rec['type']}:{rec['id']}"] += 1
    rows = []
    for key, d in agg.items():
        forms = d["forms"]
        display = forms.most_common(1)[0][0]
        lower_share = sum(c for f, c in forms.items() if f == f.lower()) / d["n"]
        tag_texts = tagged.get(key.replace(" ", "-"), set()) | tagged.get(key, set())
        if norm_key(key) in g.by_key:
            continue
        if " " not in key and is_ordinary_word(key) and lower_share > 0.5 and len(tag_texts) < 20:
            continue   # an ordinary word in ordinary prose
        texts_all = set(d["texts"]) | tag_texts
        if len(texts_all) < min_texts or d["n"] < min_count:
            continue
        ex = sorted(d["texts"], key=lambda k: -d["texts"][k])[:5]
        ex += [t for t in sorted(tag_texts) if t not in ex][:max(0, 5 - len(ex))]
        rows.append({"term": display, "label": d["labels"].most_common(1)[0][0], "count": d["n"],
                     "n_texts": len(texts_all), "n_tagged": len(tag_texts),
                     "mean_score": round(d["score"] / d["n"], 3), "example_text_ids": ex})
    rows.sort(key=lambda r: (-r["n_texts"], -r["count"], r["term"].lower()))
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    return rows


# ------------------------------------------------------------------ the link command

def default_params() -> Params:
    path = ROOT / "eval" / "results" / "ner_eval.json"
    if path.exists():
        tuned = json.loads(path.read_text()).get("tuned_params")
        if tuned:
            return Params(**tuned)
    return Params()


def emit_tables(links: list[dict]) -> None:
    """links.jsonl in the old schema (src_id, entity_kind, entity_id, method), one Parquet per
    mention table, under data/entities/tables/. data/tables/ is left alone."""
    import pyarrow as pa
    import pyarrow.parquet as pq
    names = {"memory": "muninn.memory.memory_mentions", "blog": "muninn.writing.post_mentions",
             "experiment": "muninn.research.experiment_mentions"}
    (OUT / "tables").mkdir(exist_ok=True)
    for kind, name in names.items():
        rows = [l for l in links if l["text_type"] == kind]
        pq.write_table(pa.table({
            "src_id": pa.array([r["text_id"] for r in rows], pa.string()),
            "entity_kind": pa.array([r["entity_type"] for r in rows], pa.string()),
            "entity_id": pa.array([r["entity_id"] for r in rows], pa.string()),
            "method": pa.array([r["method"] for r in rows], pa.string())}),
            OUT / "tables" / f"{name}.parquet")
        print(f"{name}: {len(rows)} rows")


def run_link(p: Params, params_note: str, tables: bool = False) -> None:
    t0 = time.time()
    texts, cache, g = load_texts(), load_span_cache(), build_gazetteer()
    OUT.mkdir(parents=True, exist_ok=True)
    per_text, links, missing = [], [], 0
    method_counts: Counter = Counter()
    for key, rec in texts.items():
        spans = cache.get(key)
        if spans is None:
            missing += 1
            spans = []   # gazetteer-only for a text GLiNER has not reached
            gl = False
        else:
            gl = True
        cands = candidates(rec, spans, g)
        ls = decide(rec, cands, p)
        links += ls
        for l in ls:
            method_counts[l["method"]] += 1
        if gl:
            per_text.append((rec, spans, covered(rec, cands, p)))
    with (OUT / "links.jsonl").open("w") as fh:
        for l in links:
            fh.write(json.dumps(l, ensure_ascii=False) + "\n")
    if tables:
        emit_tables(links)
    terms = unlinked_terms(per_text, g)
    (OUT / "unlinked_terms.json").write_text(json.dumps(terms[:500], indent=1, ensure_ascii=False))
    # tags no entity claims: the ontology's other source of candidate pages
    tagc: Counter = Counter()
    known = {f for a in g.aliases.values() for f in a.forms}
    for rec in texts.values():
        for t in rec.get("tags") or []:
            tl = t.lower()
            if tl not in known and tl[:-5] not in known:
                tagc[tl] += 1
    (OUT / "unlinked_tags.json").write_text(json.dumps(
        [{"tag": t, "count": n} for t, n in tagc.most_common(300)], indent=1))
    print(f"{len(texts)} texts ({missing} without GLiNER spans), {len(links)} links, "
          f"{len(terms)} unlinked terms, {time.time() - t0:.0f}s; params {params_note}")
    print("methods:", dict(method_counts))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("cmd", choices=["spans", "link"])
    ap.add_argument("--limit", type=int, help="spans: stop after N texts")
    ap.add_argument("--params", help="link: JSON file of Params (default: tuned_params from ner_eval.json)")
    ap.add_argument("--emit-tables", action="store_true",
                    help="link: also write the three mention tables (old schema) to data/entities/tables/")
    a = ap.parse_args()
    if a.cmd == "spans":
        run_spans(a.limit)
    else:
        if a.params:
            p, note = Params(**json.loads(Path(a.params).read_text())), a.params
        else:
            p = default_params()
            note = "tuned_params" if p != Params() else "defaults"
        run_link(p, note + " " + json.dumps(asdict(p)), a.emit_tables)


if __name__ == "__main__":
    main()
