# abstract-coverage — results

Before summarising a long document, can a cheap model pick the sentences worth summarising? The idea: write, once
per genre, the questions a reader wants a summary to answer (for a paper: what problem, what method, what results),
score every sentence against them, and keep the best within a word budget. This experiment tests that selection
step on 100 arXiv papers, by how much of the author's own abstract each extract covers. The documents are the paper
bodies without their abstracts. Round 3 turns the question around: given the abstract, find where the paper
supports it. The skimmer tested throughout is `mix_squad_hotpot` from skimmer-vs-provence, a 17M encoder that is
also the model in Page Skimmer, a browser extension (oaustegard/browser-extensions) that extracts and highlights the
sentences of a web page that answer a set of questions.

## Answer

Does question-guided selection pick better sentences from a paper than simply taking its opening? Barely, and only
with a large model. ROUGE-2 recall of the abstract at 250 words is 0.156 for the opening,
0.184 for Provence, a 430M-parameter pruner, <!-- @evidence[[results/metrics.json#arms.provence.250.rouge2_recall.0]] -->
and 0.150 for the 17M skimmer. <!-- @evidence[[results/metrics.json#arms.mix_squad_hotpot.250.rouge2_recall.0]] -->
Provence's lead over the opening shrinks to nothing at 500 and 1,000 words, and filling part of the budget with the
opening and the rest by question did not beat the opening on papers held out from choosing the split. The abstract
is not in the text the arms read; why the opening shares so much with it was not measured.

A different task, finding where a paper supports the abstract it already has, suits keyword matching: a blind
judge rated BM25's best sentence as full support for an abstract sentence 61% of the time, the skimmer's 31%.
<!-- @evidence[[results/judge.json#share_rated_2.bm25.0]] -->
ROUGE was the only measure for rounds 1 and 2; a summariser reading the extracts, or a genre that does not open
with a summary, could change the first answer.

## Findings

1. With an abstract sentence as the query, BM25 finds supporting sentences about twice as often as the skimmer
   (Round 3). A blind judge rated the top sentence as full support for 61% of 120 abstract sentences with BM25,
   31% with the skimmer, <!-- @evidence[[results/judge.json#share_rated_2.mix_squad_hotpot.0]] -->
   a paired gap of 0.30 (95% CI 0.20 to 0.40). <!-- @evidence[[results/judge.json#paired_rated_2_minus_skimmer.bm25.0]] -->
   Fusing the two rankings lands between them, at 51%. <!-- @evidence[[results/judge.json#share_rated_2.hybrid.0]] -->
2. An extract built from the abstract's sentences comes close to the best possible one (Round 3). BM25's covers
   0.473 of the abstract's bigrams at 500 words, <!-- @evidence[[results/support.json#extract_rouge2.bm25.500]] -->
   against 0.544 for the greedy oracle and 0.278 for the opening. The measure is circular (the query is the
   target), so it shows how near each arm gets to the oracle, not how good the extract is. Such an extract is
   what a reader checking the abstract against the paper would read.
3. Only Provence beats the opening with the five fixed questions, and only at 250 words (Round 1):
   by 0.028 (95% CI 0.009 to 0.047). <!-- @evidence[[results/metrics.json#vs_lead_rouge2.provence.250.0]] -->
   At 500 words the gap is 0.011 with a CI that crosses zero. <!-- @evidence[[results/metrics.json#vs_lead_rouge2.provence.500.0]] -->
4. The skimmer Page Skimmer ships loses to the opening (Round 1). At 500 words it covers
   0.248 of the abstract's bigrams, <!-- @evidence[[results/metrics.json#arms.mix_squad_hotpot.500.rouge2_recall.0]] -->
   against 0.278, a paired gap of 0.030 (95% CI 0.008 to 0.052).
   Joining the questions into one query narrows that to 0.018, inside the noise.
5. Starting with the opening and filling the rest by question does not beat the opening alone (Round 2). With the
   opening's share chosen on 50 papers, no arm beat the opening on the other 50 (a small test half: Provence at
   500 words is -0.014, 95% CI -0.043 to +0.015):
   -0.014. <!-- @evidence[[results/mix.json#arms.provence.test.500.vs_lead.0]] -->
6. The documents do not contain their abstracts (Round 2 check). The best-matching 200-word window of a paper
   recalls a median 0.276 of its abstract's bigrams, <!-- @evidence[[results/leak_check.json#best_window_rouge2.median]] -->
   at most 0.513, and that window usually sits mid-paper (median position 0.48), not at the opening. <!-- @evidence[[results/leak_check.json#best_window_position_median]] -->
7. Opening plus closing, the pre-registered favourite, is worse than the opening alone at 250 and 500 words
   (Round 1): 0.225 against 0.278 at 500. <!-- @evidence[[results/metrics.json#arms.lead_tail.500.rouge2_recall.0]] -->

## Method

- **Data.** `ccdv/arxiv-summarization` test split (Cohan et al. 2018), 100 papers sampled with seed 0 among those
  of 2,000-8,000 words (`run/prep.py`). The dataset keeps the abstract apart from the article; its text is
  lowercased, with maths and citations replaced by placeholders, which `prep.py` drops. Sentences are split at the
  dataset's tokenised full stops.
- **Questions** (rounds 1-2, fixed before any run): what problem the paper addresses, what method it proposes,
  its main results, how it is evaluated and on what data, its main contribution.
- **Arms.** Position: the opening (lead), half opening and half closing (lead+tail), random. BM25 (`bm25s`,
  English stop words) with the questions as one query. Provence (`naver/provence-reranker-debertav3-v1`, as in
  skimmer-vs-provence) and three skimmer checkpoints (the shipped tool-output model, and `mix_squad` and
  `mix_squad_hotpot` from skimmer-vs-provence round 2), each scoring the whole paper once per question
  (`run/score.py`). Selection takes the questions in turn, each adding its best unchosen sentence, until the budget
  is full; extracts return to document order. `_comb` arms score the questions joined into one query.
  A greedy ROUGE-2 oracle gives the ceiling.
- **Metric** (`run/evaluate.py`): ROUGE-2 recall of the extract against the abstract (`rouge-score`, Porter stemming)
  at 250, 500 and 1,000 words; 2,000-resample paired bootstraps against lead and lead+tail.
- **Round 2** (`run/mix.py`): the opening fills a share of the budget (0 to 1 in quarters), questions the rest;
  the share is chosen per arm on papers 0-49 and tested on papers 50-99.
- **Round 3** (`run/support.py`, `run/judge.py`): each abstract sentence of 4 words or more (581 over the 100
  papers) is a query. Arms: the skimmer `mix_squad_hotpot`, BM25, and their reciprocal rank fusion. Extracts at 250
  and 500 words take the claims in turn, as in round 1. The support ratio, per claim, is the ROUGE-2 recall of the
  claim by an arm's top three sentences divided by the same for the best three (a greedy per-claim oracle); it
  covers the 573 claims whose oracle recall is at least 0.05. The judge sees 120 abstract sentences drawn from all
  581, each paired with each arm's top sentence (259 distinct pairs, shuffled, no arm named), and rates each 2
  (states or directly evidences the claim), 1 (partial) or 0. The judge was a Claude model, run once on all pairs
  through `claude -p`; it was not checked against human ratings, and a model judge may also favour shared wording.
- **Caveat for the learned models.** The text is lowercased with maths and citations removed, which none of them
  saw in training; BM25 is indifferent to it.
- **Cost.** CPU only. Provence took 5,727 s for the 100 papers, a skimmer about 1 s per paper for five questions.
  The judge was one call. `data/` and `out/` are regenerated by `prep.py` and the scoring scripts.

## Log

### Round 1: eleven arms on 100 papers (2026-12-20)

ROUGE-2 recall against the abstract:

| arm | 250 words | 500 words | 1,000 words | vs lead at 500 (95% CI) |
|---|---|---|---|---|
| oracle | 0.417 | 0.544 | — | +0.266 (+0.244 to +0.288) |
| provence | 0.184 | 0.288 | 0.404 | +0.011 (-0.012 to +0.034) |
| lead | 0.156 | 0.278 | 0.396 | — |
| mix_squad_hotpot_comb | 0.157 | 0.261 | 0.377 | -0.018 (-0.041 to +0.006) |
| bm25_comb | 0.164 | 0.258 | 0.394 | -0.020 (-0.040 to +0.000) |
| mix_squad_hotpot | 0.150 | 0.248 | 0.370 | -0.030 (-0.052 to -0.008) |
| random | 0.137 | 0.239 | 0.355 | -0.039 (-0.062 to -0.017) |
| mix_squad | 0.145 | 0.235 | 0.352 | -0.043 (-0.065 to -0.020) |
| lead_tail | 0.111 | 0.225 | 0.380 | -0.053 (-0.076 to -0.030) |
| mix_squad_comb | 0.137 | 0.225 | 0.343 | -0.053 (-0.077 to -0.029) |
| shipped_comb | 0.123 | 0.215 | 0.330 | -0.063 (-0.090 to -0.038) |
| shipped | 0.119 | 0.210 | 0.331 | -0.068 (-0.096 to -0.041) |

The greedy oracle was run at 250 and 500 words only, for time.

Predictions at 500 words, from PLAN.md: oracle 0.45 (0.544), lead+tail 0.20 (0.225), lead 0.18 (0.278), Provence
0.20 (0.288), `mix_squad` 0.19 (0.235), shipped skimmer 0.13 (0.210), BM25 0.12 (0.258), random 0.10 (0.239).
Every arm landed higher than predicted; the ordering of lead and lead+tail was wrong, so the planned comparison
against lead+tail was joined by one against lead, added after the run (`vs_lead_rouge2` in `results/metrics.json`).
Random at 0.239 shows how much any 500 words of a paper share with its abstract.

The background job was killed once by the session's 2-hour limit during Provence (paper 54 of 100) and resumed
from its per-paper checkpoint.

### Round 2: the opening plus question picks (2026-12-20)

Oskar asked for the extension's default extract to be the page's opening plus question-matched sentences.

| arm | share chosen on 0-49 | dev R2 at shares 0 / .25 / .5 / .75 / 1 | test vs lead, 250 | 500 | 1,000 |
|---|---|---|---|---|---|
| provence | 0.0 | 0.302 / 0.299 / 0.295 / 0.286 / 0.267 | +0.001 | -0.014 | -0.007 |
| bm25_comb | 0.0 | 0.281 / 0.280 / 0.275 / 0.270 / 0.265 | -0.020 | -0.047 | -0.010 |
| mix_squad_hotpot | 0.0 | 0.267 / 0.263 / 0.263 / 0.266 / 0.265 | -0.036 | -0.056 | -0.039 |
| mix_squad_hotpot_comb | 0.0 | 0.281 / 0.278 / 0.275 / 0.272 / 0.265 | -0.031 | -0.054 | -0.036 |
| mix_squad | 1.0 | 0.251 / 0.253 / 0.254 / 0.262 / 0.264 | -0.002 | +0.002 | -0.000 |
| mix_squad_comb | 1.0 | 0.245 / 0.248 / 0.253 / 0.259 / 0.263 | -0.004 | +0.002 | -0.001 |

Share 1.0 is the opening alone, except that words the opening leaves unused at the budget's edge go to question
picks, which is why those rows differ from lead by ±0.004.

Dev means at 500 words. Lead on the test half: 0.173, 0.295, 0.399. Every share curve is flat within about 0.01 or
falls toward the opening; the arms that chose share 0 then scored at or below the opening on the 50 test papers,
which says the dev differences were noise. Mixing gives no measurable gain over the better of its two parts.

Oskar asked whether papers that open with an abstract make the opening a cheat. Not here: the article field
excludes the abstract, and no 200-word window recalls more than 0.513 of its bigrams (`run/leak_check.py`). The
opening's overlap with the abstract comes from elsewhere, plausibly the introduction, though that was not measured. On a live arXiv page
the abstract is printed at the top, and there the opening is the abstract.

### Round 3: the abstract as the question (2026-12-20)

Oskar: for papers, the point might be to find the places that support the abstract; for news, the headline and
the standfirst. Each abstract sentence became a query.

| arm | extract R2 at 250 | at 500 | per-claim support ratio (95% CI) | claims at ratio ≥ 0.8 |
|---|---|---|---|---|
| oracle | 0.417 | 0.544 | — | — |
| BM25 | 0.363 | 0.473 | 0.756 (0.740-0.772) | 48% |
| fusion | 0.341 | 0.443 | 0.706 (0.689-0.723) | 39% |
| skimmer `mix_squad_hotpot` | 0.271 | 0.385 | 0.500 (0.477-0.522) | 16% |
| lead | 0.156 | 0.278 | — | — |

The support ratio is ROUGE-2 recall of a claim by an arm's top three sentences over the same for the best three
(a greedy oracle per claim), over the 573 claims the paper restates at all. Both measures reward shared words,
which is how BM25 ranks, and the two arms chose different top sentences for 77% of the judged claims, so a judge
was run.

| judge, 120 claims | rated 2 (full support) | rated 1 or 2 | mean rating |
|---|---|---|---|
| BM25 | 0.608 (0.525-0.692) | 0.933 | 1.54 |
| fusion | 0.508 (0.417-0.592) | 0.875 | 1.38 |
| skimmer | 0.308 (0.233-0.392) | 0.658 | 0.97 |

The prediction (BM25 at least 10 points ahead on full support, fusion between) held: BM25 led by 30 points.
The skimmer was trained on questions, and a declarative claim is a different kind of query; BM25 needs no training
and an abstract sentence shares its key terms with the passage that supports it. Page Skimmer's summary check uses
BM25 for this reason (oaustegard/browser-extensions, page-skimmer 0.5.0).
