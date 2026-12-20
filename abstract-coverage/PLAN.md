# abstract-coverage — plan

## Question

Before writing an abstract of a long document, can a cheap query-conditioned scorer pick the sentences worth
summarising? The idea (Oskar, 2026-12-20): write once, for a genre, the questions a reader wants an abstract to
answer; score every sentence of the document against them; keep the top sentences within a budget; summarise from
those only. This is extract-then-abstract with fixed per-genre questions, as in the TAC 2010-2011 guided
summarisation task. This round tests the extract step alone, with no summariser and no paid calls: how much of the
author's own abstract does each extract cover?

## Data

`ccdv/arxiv-summarization` test split (Cohan et al. 2018: arXiv papers with their abstracts; text lowercased and
tokenised, math and citations replaced by `@xmath`/`@xcite` placeholders, which we rewrite as `[math]` and drop).
100 papers sampled with seed 0 among those of 2,000-8,000 words. Sentences split at tokenised full stops.

## Questions (paper genre, fixed before any run)

1. What problem does this paper address?
2. What method or approach do the authors propose?
3. What are the main results?
4. How is the method evaluated, and on what data?
5. What is the main contribution or conclusion of this work?

## Arms

- **Position:** lead (first sentences), lead+tail (half the budget from the start, half from the end), random.
- **BM25:** the five questions as one query.
- **Provence** (`skimmer-vs-provence/run/provence.py`) and **skimmers** (shipped, `mix_squad`,
  `mix_squad_hotpot` from skimmer-vs-provence round 2), each scoring the whole paper once per question.
  Selection: round robin over the questions (each takes its next-best unchosen sentence) until the budget is full.
  The skimmers are also scored with the five questions joined into one query (one pass), greedy by score.
- **Oracle:** greedy selection maximising ROUGE-2 recall against the abstract (upper bound).
Extracts are put back in document order.

## Metric

ROUGE-1 and ROUGE-2 recall of the extract against the abstract (`rouge-score`, Porter stemming) at budgets of 250,
500 and 1,000 words, averaged over papers, with paired bootstrap CIs against lead+tail.

## Predictions (before any run)

ROUGE-2 recall at 500 words: oracle 0.45, lead+tail 0.20, lead 0.18, Provence 0.20, `mix_squad` 0.19, shipped
skimmer 0.13, BM25 0.12, random 0.10. Question-guided extraction beats lead+tail: no, ties at best; papers put
their abstract's content in the introduction and conclusion, and position captures most of it.

## Round 2: the opening plus question picks

Oskar, after round 1: make the extract the page's opening plus question-matched sentences. `run/mix.py` fills a
share f of the budget (0, 0.25, 0.5, 0.75 or 1) with the opening and the rest by round robin over the questions,
picks f per arm on papers 0-49, and reports papers 50-99 against lead. No numeric prediction was written down
before this run.

## Round 3: the abstract as the question

Oskar: for a paper, the point might be to find the places in the paper that support the abstract. `run/support.py`
scores the paper against each abstract sentence (skimmer `mix_squad_hotpot`, BM25, and their reciprocal rank
fusion) and measures ROUGE-2 of a round-robin extract against the abstract, which is circular on purpose (it shows
how near the oracle each arm gets), plus per-claim recall of each arm's top three against a greedy three-sentence
oracle. Because both measures reward shared words, `run/judge.py` adds a blind model judge on 120 random abstract
sentences. Its prediction, in the script before it ran: BM25's top sentence is rated full support at least 10
points more often than the skimmer's, and the fusion falls between them.
