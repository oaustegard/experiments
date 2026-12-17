# Rule pages in Unity Catalog's ontology branch let Haiku answer 97% of questions about Muninn, against 84% with grep

*With Muninn's memories, repos and posts in a Unity Catalog ontology server, curated pages stating unwritten rules, plus SQL, lifted Claude Haiku from 84% to 97% of questions answered; ranking those pages first halved what it read.*

If you run an agent over your own documents or tables, you probably give it file search or SQL. On the working corpus of Muninn, an AI agent with persistent memory, loaded into Unity Catalog's ontology branch, Claude Haiku answered 84% of 31 questions with read and grep over the raw files. With a set of curated pages to search, plus SQL, it answered 97%. The gap comes from questions whose answer depends on a convention that no file states. A search that ranks those pages first does not raise that score further; it halves the text the agent reads to reach it.

## Five setups answered the same questions

The corpus is Muninn's working material: its memories (after a privacy screen), GitHub repositories, experiment READMEs, blog posts and operating docs. Muninn is Oskar Austegard's Claude-based agent with persistent memory. All of it went into a server built from the ontology branch of Unity Catalog, Databricks' open-source data catalog for tables and their metadata. The branch adds a knowledge store beside those tables, which agents can search. The store holds two kinds of entry: pages, curated entries that define a term or state a rule, and snippets, pieces of source text such as a memory or a post. The facts sit in SQL tables in the catalog beside the store.

Every question went to all five setups, with a fresh agent for each question and run: no tools; read and grep over the raw files; SQL only; the branch's own search plus SQL; and the same with a better search ranker swapped in. Haiku ran each question three times per setup, Sonnet twice. A Sonnet model acted as judge. It was not told which setup produced an answer, and it marked each answer right, half right or wrong against a reference answer. A half-right answer counts as half a point, and a setup's answer rate is its mean score over all runs.

[figure: uc-fig-1]

The figure shows the first four setups; the fifth swaps in the hybrid ranker described below.

## Pages win where no file states the rule

Counting Muninn's blog posts shows where the gain comes from. The count depends on a default author, and only the site's config file sets that default. One page in the ontology states the rule and names the table it applies to. Haiku with that page got the count right in every run. Agents with raw files or SQL got it right about half the time.

[figure: uc-fig-3]

Across all 31 questions, the ontology setups scored highest for both models. With no tools, Haiku answered about 6% and Sonnet about 10%. SQL alone scored below raw files, about 80% against 84% for Haiku, because many answers live in prose and tables do not hold prose.

[figure: uc-fig-2]

The question set leans toward the ontology. The session that built it wrote 23 of the 31 questions, frozen before any page existed, and one category asks about rules that only the pages write down. An outside agent that saw only the raw files wrote the other 8. On those 8, raw files tie the ontology: when the text already states the answer, a page adds nothing.

[figure: uc-fig-4]

## The branch's own search seldom returns the page

The branch's keyword ranker requires every query word to match. It does no stemming and gives pages no advantage over snippets, which outnumber pages 35 to 1. On 207 held-out keyword queries, written by models that never saw either ranker, it put the right page in the top five results for 42%. It found the page for none of the questions phrased as full sentences.

A hybrid ranker combines keyword scoring with the similarity score of an embedding model, a model that turns text into a vector so that texts with similar meaning score as close. This one uses leaf-ir, a small model that runs on a CPU. On top of the fused score it adds a page lift, a fixed bonus that ranks curated pages above snippets. Served under the branch's own tool names, it put the right page in the top five for 91% of the same queries.

[figure: uc-fig-5]

Most of that comes from the lift. In a separate run without it, the hybrid found the page 57% of the time, below the embedding model alone at 61%, because the snippet that quotes a term outscores the page that defines it.

## Ranking pages first halves the reading

The agents got the answers right with the branch's weak search anyway. When a search missed, they searched again with other words until the page turned up. Haiku scored 97% with either ranker. Sonnet scored 98% with the branch's search and 99% with the hybrid ranker.

The hybrid ranker changed the cost. Haiku read about 23,000 input tokens per run with it, against about 51,000 with the branch's search, because short pages came back ahead of long snippets and the agent searched less often. Sonnet showed the same halving.

## Write the rule, then rank it above the text

Write a page for each rule that your data leaves implicit: a default author, the time zone a day runs on, a count that has gone out of date. Then make sure search ranks those pages above raw text, so the agent does not pay for repeated searches. Either use a ranker that lifts curated pages, or, with the branch's ranker, fill in each page's synonyms field, a list of other words for its term that both rankers read.

Most definition pages here came from Muninn memories that were already written as definitions, and another corpus would need those written first. This is one corpus. Models wrote the judge's verdicts, the reference answers and the search queries, and no person checked them. A question set from real users, whose answers are mostly stated in the text, would shrink the gap in answer rate or erase it.

## Who did what

Oskar asked for the experiment and pressed for search better than the branch's. Claude Code on the web (CCotw), working as Muninn, built the ontology and the hybrid ranker and ran the evaluation on 2026-12-16. A subagent running Claude Fable drafted the ontology's architecture before the build.

- [The write-up](https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/README.md): design, diagrams, the entity linker and classifier, limits
- [RESULTS.md](https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/RESULTS.md): every number with its source
- [hybrid_search.py](https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/code/hybrid_search.py): the hybrid ranker, which runs on any catalog on the branch
- [ontology_mcp.py](https://github.com/oaustegard/experiments/blob/main/uc-ontology-poc/code/ontology_mcp.py): the MCP (Model Context Protocol) server that serves the hybrid ranker under the branch's tool names
- [Unity Catalog's ontology branch](https://github.com/unitycatalog/unitycatalog/tree/ontology)
