# Post brief: uc-ontology-poc post rewrite

## Thesis

Curated pages that write down the rules a body of data never states let a small model answer questions about that data better than raw files or SQL, and a search that ranks those pages first halves what the agent reads to get there.

## Reader

Someone who runs an agent over their own documents, tables or catalog and gives it file search or SQL today, and is weighing whether a curated knowledge layer such as Unity Catalog's ontology branch is worth the writing.

## Findings

1. **Pages that state the unwritten rules raise the answer rate.** With the ontology's search and read tools plus SQL, Claude Haiku answers 97% of 31 questions about the corpus, against 84% with read and grep over the same raw files. The gain sits in questions whose answer is a convention no file states. Example: counting Muninn's blog posts depends on a default author set only in the site's config file; one page states the rule, and Haiku with that page gets the count right in every run, while agents with raw files or SQL get it right about half the time. How sure: measured on 31 questions, three Haiku runs per question and setup, scored by a Sonnet judge blind to the setup; Sonnet shows the same order. Evidence: RESULTS.md finding 1; figures uc-fig-2, uc-fig-3, uc-fig-4.
2. **The branch's own search rarely surfaces the page; a hybrid ranker with a lift for pages finds it about nine times in ten.** The branch's keyword ranker requires every query word to match, does no stemming and gives pages no edge over the far more numerous snippets, so it puts the right page in the top five for about four in ten keyword queries and for none of the full-sentence questions. A hybrid ranker (keyword scoring plus a small CPU embedding model, fused, with a fixed score lift for curated pages), served under the branch's own tool names, finds it for 91%. The page lift does most of that work. How sure: measured on 207 held-out keyword queries, with weights tuned on queries for the other half of the pages; a separate Sonnet test set agrees. Evidence: RESULTS.md findings 2 and 3; figure uc-fig-5.
3. **Ranking pages first halves the cost of an answer at the same accuracy.** With the hybrid ranker in place of the branch's search, Haiku scores the same and reads about half the input tokens per answer, because short pages come back ahead of long snippets and the agent searches less often. Sonnet shows the same halving. How sure: measured on the same 31 questions and runs as finding 1. Evidence: RESULTS.md finding 4.

## Design

One person's working corpus (Muninn's memories after a privacy screen, GitHub repositories, experiment READMEs, the blog's posts, operating docs) sits in a Unity Catalog server built from the ontology branch: SQL tables for facts, curated pages for definitions and counting rules, and snippets of source text. The same questions go to fresh agents with different tools: none; read and grep over the raw files; SQL only; the ontology's search plus SQL; the hybrid ranker plus SQL. A Sonnet judge, not told the setup, marks each answer right, half right or wrong against a reference answer. Search is scored separately: the share of queries that put a known target page in the top five, on queries written by models that never saw the ranker.

## Limits

Of the 31 questions, 23 come from the session that built the ontology, frozen before any page existed, and the other 8 from an outside agent; and one category asks about rules only the pages write down, so the question set favours the ontology by design. On those 8 (part of the 31, not extra), written by an agent that saw only the raw files, raw files tie the ontology: when the answer is written in the text, pages add nothing. The definition pages come mostly from Muninn memories already written as definitions; another corpus needs those written first. The judge, the reference answers and the search queries all come from models, and no person checked them. It is one corpus. A question set from real users whose answers are mostly stated in the text would shrink or erase the gap in finding 1.

## Surprises

SQL alone scores below raw files (about 80% against 84% for Haiku): many answers live in prose, which tables do not hold.

## Ruled out

Adding an embedding model to keyword search does not help on its own: without the lift for pages, the hybrid finds the page for 57% of held-out queries, below the embedding model alone at 61%, because snippets outnumber pages 35 to 1 and the snippet that quotes a term outscores the page that defines it.

## Use it

Write a page for each rule your data leaves implicit (a default author, the time zone a day runs on, a count that is out of date) and make sure search ranks those pages above raw text: use a ranker that lifts curated pages, or, with the branch's ranker, write synonyms for each page.

## Terms

Unity Catalog: Databricks' open-source data catalog, which registers tables and their metadata.
ontology branch: a development branch of Unity Catalog that adds a knowledge store beside the tables, searchable by agents.
page: a curated entry in the knowledge store that defines a term or states a rule, and can name the table it applies to.
snippet: a piece of source text (a memory, post, README) synced into the knowledge store.
MCP: Model Context Protocol, the standard way an agent calls a tool server; the branch offers search and read tools through it.
hybrid ranker: a search ranker that combines keyword scoring with an embedding model's similarity score.
embedding model: a model that turns text into a vector so texts with similar meaning score as close; here leaf-ir, a small one that runs on a CPU.
page lift: a fixed score bonus that ranks curated pages above snippets.
top five: whether the right page appears among the first five search results.
synonyms: a field on each page listing other words for its term, which both rankers read.
Haiku, Sonnet: Claude Haiku (small, cheap) and Claude Sonnet (larger) models.
judge: a model that scores each answer against a reference answer.
Muninn: Oskar Austegard's Claude-based agent with persistent memory; the corpus is its working material.
CCotw: Claude Code on the web, which runs Muninn's heavy work.

## Links

https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/README.md: the write-up, with design, diagrams, the entity linker and classifier, and limits.
https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/RESULTS.md: every number with its source.
https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/code/hybrid_search.py: the hybrid ranker, which runs on any catalog on the branch.
https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/code/ontology_mcp.py: the MCP server that serves the hybrid ranker under the branch's tool names.
https://github.com/unitycatalog/unitycatalog/tree/ontology: Unity Catalog's ontology branch.
figure uc-fig-1: the setups; one question goes to agents with different tools, and a blind Sonnet judge scores each answer.
figure uc-fig-2: share answered correctly per setup for Haiku and Sonnet; ontology plus SQL is highest for both.
figure uc-fig-3: the published "Blog author" page, which states the default-author rule and names its table.
figure uc-fig-4: Haiku by question set; the ontology wins on unwritten rules, raw files tie it on questions whose answer is in the text.
figure uc-fig-5: share of queries with the right page in the top five, branch search against the hybrid ranker, on three query sets.

## Credits

Oskar asked for the experiment and pressed for search better than the branch's. Claude Code on the web (CCotw), working as Muninn, built the ontology and the hybrid ranker and ran the evaluation on 2026-12-16; a subagent running Claude Fable drafted the ontology's architecture before the build. The corpus is Muninn's own.

## Answers

1. Figures are the existing post's figures, at /tmp/postcheck/figs/uc-fig-1.html to uc-fig-5.html. Mark each in the draft as `[figure: uc-fig-N]`. uc-fig-1: the setups, one question to agents with different tools, scored by a blind Sonnet judge. uc-fig-2: share answered correctly per setup, Haiku and Sonnet. uc-fig-3: the published "Blog author" page stating the default-author rule. uc-fig-4: Haiku by question set, unwritten-rule questions against the outside agent's questions. uc-fig-5: share of queries with the right page in the top five, branch search against the hybrid ranker, on three query sets.
2. A half-right answer counts as half a point; the rate is the mean score over all runs (figure uc-fig-2 caption).
3. The 8 outside-agent questions are part of the 31 (23 written by the building session plus 8 by the outside agent), not extra. The draft needs correcting; the brief's Limits now says so.
4. Yes. Both are recall in the top five on the same 207 held-out Haiku keyword queries (branch 42%, hybrid 91%).
5. Yes: about 6% for Haiku with no tools (6.5% measured); Sonnet about 10%.
6. The published post has a hero image at /images/blog/unity-catalog-ontology/hero.jpg, alt text: an old wooden library card-catalog cabinet in deep indigo, one drawer open with index cards, three loose cards on top (one coral), against coral and sage shapes joined by network lines, three-ink risograph print. Nothing in the sources says whether to keep it; reusing it is the default unless told otherwise.
