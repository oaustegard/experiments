# uc-ontology-poc

Unity Catalog is Databricks' open-source data catalog. Its
[`ontology` branch](https://github.com/unitycatalog/unitycatalog/tree/ontology) adds a knowledge store
beside the tables: curated pages that define terms and rules, snippets of source text, and an MCP
endpoint an agent can search. This proof of concept runs the branch on one person's working corpus and
adds three parts the branch does not have: a hybrid ranker served under the branch's MCP tool names,
an entity linker that fills the catalog's mention tables, and a classifier that abstains when it is
unsure. With the branch's ontology and a SQL tool, Claude Haiku answered 97% of 31 questions about the
corpus (counts, project facts, counting conventions), against 84% when it could only read and grep the
source files. The
hybrid ranker kept that score and halved the input tokens per answer. On a sample of texts whose mentions
Claude Sonnet marked, the entity linker scored F1 0.91 where exact name matching
scored 0.77.

The corpus is private: the memories, repositories, posts and experiment notes of Muninn, the
persistent-memory setup Oskar Austegard runs Claude with. The data, the ontology files and the
evaluation runs live in a private repository. This folder holds the design, the reusable code, the
diagrams and aggregate numbers only. Claude Code on the web (CCotw) did the build and the evaluation
on 2026-12-16, at Oskar's request; a subagent running Claude Fable drafted
the ontology's architecture before the build. The
blog post [A Unity Catalog ontology raised Haiku from 84% to 97% on questions about
Muninn](https://muninn.austegard.com/blog/unity-catalog-ontology.html) tells the story for a general
reader. [`RESULTS.md`](RESULTS.md) has the numbers with their sources.

## Ecosystem

![Five sources feed a build step that writes Parquet tables and ontology files; the Unity Catalog server holds the catalog, the knowledge store, connectors, the KeywordRanker and the MCP endpoint; the agents use a SQL MCP and either the branch's MCP or the hybrid search MCP, and a judge scores the answers.](diagrams/ecosystem.svg)

In all four diagrams, ink boxes are what the branch or a standard tool provides and coral boxes are
what this experiment added. The five sources are Muninn's memory store, 93 GitHub repositories with
119 Claude skills, the experiments repository (a 315-entry index and 104 READMEs), the 160 posts of
muninn.austegard.com, and 20 operating docs from the hub repository that runs Muninn's cloud sessions.

The branch, at commit `6443f5a`, adds a knowledge store to Unity Catalog. A domain is a set of
catalog objects selected by tags. Inside a domain live **pages** (a page is DEFAULT, CLASS, PROPERTY
or RELATIONSHIP, and DRAFT or PUBLISHED) and **snippets**, which connectors sync from outside text:
`markdown_folder` reads a folder of markdown files and `csv_glossary` reads a term list. An MCP endpoint
at `/api/2.1/unity-catalog/mcp/ontology` offers three read tools: `ontology_search`,
`ontology_get_asset_info` and `ontology_list_domains`. Search goes through the branch's
`KeywordRanker`.

The server was built from source in GitHub Actions and run in the session inside a jail with no
network, behind a socket relay. It held:

| object | count |
|---|---|
| external tables in catalog `muninn` | 11 |
| domains | 7 |
| pages: 140 DEFAULT and 34 typed, all published, plus 5 drafts | 179 |
| snippets, in 8 sources | 6,108 |

Answering agents were headless `claude -p` processes with one tool setup each, a fresh agent
per question per run. Haiku ran each question three times per setup and Sonnet twice:

| setup | tools |
|---|---|
| A0 | none |
| A1 | read and grep over the raw source files |
| A2 | SQL only: DuckDB over the Parquet tables, read-only |
| A3 | the branch's ontology MCP plus SQL |
| A4 | the hybrid search MCP plus SQL |

A Sonnet judge, not told which setup produced an answer, marked each one right, half right or wrong
against a reference answer.

## Data sources and processing

![Each source group maps to three outputs: SQL tables, curated pages and snippets of source text, plus the privacy funnel, mention tables, cluster labels, page synonyms and the 32 KiB snippet split.](diagrams/pipeline.svg)

The build turns each source into up to three things. **Tables** answer counting and joining questions
in SQL. **Pages** are curated text: the 7 classes, 18 properties and 9 relationships of a small
model written in Turtle; 8 counting conventions written by hand (which day a timestamp belongs to,
who wrote a post when no author is named); 8 operating rules taken from the hub
docs; and 124 definitions copied from Muninn's reference memories, which were already written as
definitions. **Snippets** carry the
source text itself, split to the branch's 32 KiB cap.

Memories pass a privacy screen before anything else reads them. A tag filter and a secret filter
pass 4,799 memories; Claude Haiku then reads them in batches and flags personal, health,
job-search and confidential content. A batch that fails is dropped whole, so the screen fails closed.
It kept 4,391. Nothing it flagged reached a table, a page or a snippet.

Some table columns come from a model. Haiku wrote a one-line headline for each memory and, for each
experiment, an outcome from a closed list (positive, negative, mixed, built,
inconclusive, in progress), by three votes with disagreement left blank. Cluster labels and mention tables come from the classifier and the
linker described below.

## Hybrid search

![A query becomes stemmed tokens and a leaf-ir vector; BM25 over the head field, BM25 over the body and cosine similarity are each z-scored over all indexed documents and combined with weights plus a lift for pages.](diagrams/hybrid.svg)

The branch's `KeywordRanker` requires every query term to appear, does no stemming, ranks title and
synonym matches above body matches, and gives pages no advantage over snippets. Haiku wrote about
three keyword queries for each of 140 target pages; the 207 queries for the 70 pages not used in tuning are
the held-out test set. The branch's ranker put the target page in the top five for 42% of them. For
140 full-sentence questions it put the target in the top five for none, because a sentence almost
always holds some word the target lacks.

[`code/hybrid_search.py`](code/hybrid_search.py) replaces the ranking; the documents, ids and result
format stay the branch's. It indexes the 6,282 searchable documents (the 174 published pages and 6,108
snippets; drafts are not searchable), read through the server's API, so every result carries an id that `ontology_get_asset_info` accepts.

- **Tokens.** NFKC normalisation, lowercase, then a name such as `kokoro-demo` is kept whole and also
  split into its parts. Stop words are removed and the rest stemmed with Snowball.
- **Two lexical fields.** BM25 over the head (title, synonyms, description) and BM25 over the body,
  as separate indexes. Any term may match.
- **Dense.** [`MongoDB/mdbr-leaf-ir`](https://huggingface.co/MongoDB/mdbr-leaf-ir), a 23M-parameter
  retrieval embedder that runs on CPU. A document's vector covers its head and the first 1,500
  characters of its body, computed once and cached.
- **Fusion.** The lexical score (head BM25 plus body BM25) and the cosine are each z-scored across
  all documents for the query, then
  `score = 0.3 × z(lexical) + 0.7 × z(cosine) + 2.0 × [document is a page]`.
  The dense weight (0.7, with 0.3 its complement), the head weight (1.0) and the page lift (2.0) were
  chosen on the queries for the other 70 pages, and z-score fusion beat reciprocal rank fusion there.

[`code/ontology_mcp.py`](code/ontology_mcp.py) serves this as an MCP server with the same three tool
names and the same result shape. `ontology_search` runs the hybrid ranker; the other two tools pass
through to the branch's server. An agent switched from one server to the other sees the same tools
and the same fields.

| method, held-out Haiku queries (207) | page in top 5 |
|---|---|
| branch `KeywordRanker` | 0.42 |
| BM25, stemmed, any term | 0.48 |
| leaf-ir alone | 0.61 |
| hybrid without the page lift | 0.57 |
| hybrid | 0.91 |

The page lift does most of the work. Without it the hybrid scores below leaf-ir alone, because
snippets outnumber pages 35 to 1 and the snippet that quotes a term often outscores the page that
defines it. On Sonnet's full-sentence questions the hybrid found the target page 99% of the time.
On snippet targets it scored level with leaf-ir (0.55 against 0.56), so the lift costs snippets
nothing.

In the agent evaluation, A4 matched A3: 97% for both with Haiku, 99% against 98% with Sonnet. A4
used about half the input tokens per run (Haiku 23k against 51k, Sonnet 15k against 34k). The two
servers return the same fields, so the difference comes from ranking. Sending 40 queries taken from
A3's logs to both servers, the hybrid's responses had a median of 2.9k characters against 10.6k,
because short pages rank above long snippets; Haiku also searched 1.3 times per run against 2.2.

Pages carry a synonyms field that both rankers read. With up to 50 Sonnet-written synonyms per page,
the branch's ranker scored 0.65 on the held-out queries and the hybrid 0.92, against 0.42 and 0.91
without them. Synonyms are worth writing if you keep the branch's ranker.

## Entity linking

![A gazetteer of aliases is matched against each text on token boundaries; distinctive names are accepted, ambiguous ones need context evidence, GLiNER spans add evidence and propose unlinked terms, and accepted links fill the mention tables.](diagrams/linker.svg)

The catalog has three mention tables (memory to entity, post to entity, experiment to entity) whose
entities are the rows of the repository, skill, experiment and paper tables. They answer questions
such as "which memories mention this repository" in SQL. The baseline fills them by exact string
match. [`code/link_entities.py`](code/link_entities.py) is a gazetteer linker that treats ambiguity
as the main problem, because many of the names in this corpus
are ordinary words: `atlas`, `perch`, `gating`, `experiments`.

1. **Gazetteer.** Each entity gets aliases: its slug, the title from its README or the index, and
   separator variants (`kokoro-demo`, `kokoro_demo`, "kokoro demo"). Text is split on letters and
   digits and matched on token boundaries, longest alias first. A name inside a longer identifier
   does not count, so `remex` inside `remex-mojo` is no link to `remex`. arXiv ids match by
   pattern, and a memory tag equal to an alias links directly.
2. **Ambiguity test.** An alias is ambiguous if it is a common English word, tested as one token in
   the vocabulary of Ettin, an open English encoder (a common word is usually one token, a coined
   name splits into several); if it has three characters or fewer; if a lowercase
   identifier appears in capitals (`BM25`, `LLM`); or if it is on a short curated list of names shared
   with a well-known outside thing. A distinctive alias links on sight with a score of 1.0, and a
   spaced variant of one starts at 0.8.
3. **Context score.** An ambiguous match starts at zero and collects evidence: backticks +0.7, a
   path or file name +0.6, a following git sha, `#number` or "(" +0.6, a cue word for the entity's
   kind nearby ("repo", "skill", "experiment") +0.5, a GLiNER span over it with a software-like label
   +0.5, capitalised mid-sentence or quoted +0.3. The bonuses add up, and the match links once
   the total reaches 1.0.
4. **GLiNER.** [`knowledgator/gliner-bi-base-v2.0`](https://huggingface.co/knowledgator/gliner-bi-base-v2.0)
   tags nine labels (software project, AI model, research paper, dataset, organization, product,
   person, programming tool, technical concept) over 1,600-character chunks. Its spans serve as
   context evidence, link by normalised string when they equal an alias or by fuzzy match against an alias of nearly the
   same length, and otherwise become
   **unlinked terms**: names the corpus uses often that have no entity yet, ranked by how many texts
   use them.

Sonnet annotated 160 texts (memories, posts and READMEs) with 277 reference links, the gold. The
bonus weights are fixed by design; five thresholds (the accept score, the variant start, the GLiNER
score that counts as context, the GLiNER score for a string link, and a fuzzy-match ratio) were
grid-searched on 80 texts and scored on the other 80, which hold 147 of the gold links. A second
Sonnet pass over 50 texts agreed with the first at F1 0.85, roughly the ceiling for any linker scored
against this gold.

| test half, 80 texts, 147 gold links | precision | recall | F1 |
|---|---|---|---|
| exact string match (baseline) | 0.95 | 0.65 | 0.77 |
| gazetteer + context only | 0.96 | 0.86 | 0.90 |
| linker with GLiNER | 0.95 | 0.88 | 0.91 |

GLiNER adds about one point of F1; its use in this corpus is the unlinked-term list, a ready list of
pages to write. On the full corpus (4,391 memories, 160 posts and 104 READMEs, 4,655 texts) the
linker made 6,948 links in 3,151 texts and found 1,731 unlinked terms. Blog posts differ most from
the baseline: recall 0.60 against 0.24 on the test half, because posts write project names as prose
("the Kokoro demo") where memories write slugs.

## Cluster classification with abstention

The experiments index sorts 217 of its 315 experiments into 12 research clusters and leaves 98
unplaced. One Haiku call per experiment agreed with the existing clusters 70% of the time, below an
80% gate set before the run. The classifier instead asks Haiku three times, with example experiments from every cluster in the
prompt, and scores confidence as 10 × the votes for the winner plus the mean of their self-rated
certainty (1 to 3), so a unanimous, fully certain vote scores 33. Below 32.33 it abstains. In
leave-one-out cross-validation on the 217 placed experiments that cut gave 0.85 precision at 74% coverage. On the
98 unplaced experiments it labelled 52 and left the rest blank; the whole run took 96 model calls.
Its script is not in this folder, because its prompts are built from the private index.

Embedding classifiers over leaf-ir vectors scored 0.73 or lower on the same 217 and fell to 0.33 to
0.46 on a forward split: fit on experiments started before 2026-10-15, scored on the 76 started after.
Two clusters barely existed before that date, which leave-one-out scoring does not show.

## Code in this folder

| file | what it does |
|---|---|
| [`code/hybrid_search.py`](code/hybrid_search.py) | the hybrid ranker: `HybridIndex.load()`, `.search(query, k)` |
| [`code/ontology_mcp.py`](code/ontology_mcp.py) | MCP server with the branch's tool names, the hybrid ranker behind `ontology_search` |
| [`code/link_entities.py`](code/link_entities.py) | the entity linker: `spans` runs GLiNER, `link` writes links and unlinked terms |
| [`diagrams/make_diagrams.py`](diagrams/make_diagrams.py) | draws the four SVGs |
| [`results/summary.json`](results/summary.json) | aggregate numbers behind [`RESULTS.md`](RESULTS.md) |

The modules are copies from the private repository. Each reads paths relative to the folder above
its own, so place them in a `scripts/` folder of a project laid out like this:

```
data/uc_dump.json        {"pages": [...], "snippets": [...]} as listed by the branch's REST API:
                         a page has name, display_name, synonyms, description, body, domain,
                         page_type, state; a snippet has name, display_name, synonyms, body, domains
data/cache/              leaf-ir vectors, written on first load
data/tables/*.parquet    repos, skills, experiments, papers: the linker's entities
corpus/                  memories.jsonl, blog/*.md, experiments/*.md: the texts the linker reads
```

The ranker needs only `data/uc_dump.json`, so it runs on any catalog on the branch:

```python
from hybrid_search import HybridIndex
idx = HybridIndex.load()                    # embeds every document once, then caches the vectors
for doc, score in idx.search("which day does a timestamp belong to", k=5):
    print(doc.kind, doc.id, doc.title, round(score, 2))
```

`python3 scripts/ontology_mcp.py --port 18090` serves it over streamable HTTP at `/mcp`, forwarding
`ontology_get_asset_info` and `ontology_list_domains` to a branch server at `127.0.0.1:18080`. The
linker's table and corpus readers follow this corpus's schema and need adapting for another one; its
curated word lists here omit one private repository's name.

Dependencies: `bm25s`, `PyStemmer`, `numpy` and `sentence-transformers` for the ranker; `mcp` for the
server; `gliner`, `transformers`, `torch` and `pyarrow` for the linker.

## Limits

23 of the 31 questions came from the session that built the ontology, frozen before any page existed.
One category (counting conventions) asks about rules that only the pages write down, so it favours the
ontology by design. On the 8 questions written by an outside Sonnet agent with no view of the ontology,
Haiku scored 100% with raw files, 98% with A3 and 100% with A4: raw text ties there. The 124 definition
pages came from Muninn memories that were already written as definitions; another corpus would need
those written first. Gold for the linker and the classifier comes from a model, so the numbers measure
agreement with Sonnet; no person checked the gold.
