# Recipe: tune Shimmer for a domain with an alias overlay

Shimmer has no network to fine-tune, but it can learn a domain's names. Claude Haiku lists the other names of
each term the stock tokenizer breaks into pieces. Each group of names becomes one new vocabulary row, and the
group's token is written after every name it matches in documents and queries. On the MSD analyte catalog (a
lab-test catalog of 1,241 entries),
whose queries name analytes by gene symbols, catalog names and MeSH terms that often differ from the
documents' wording, this lifts recall@10
from 0.623 to 0.812 with no labelled queries, and to 0.864 when 115 labelled queries set the row weight. A
hand-built dictionary of HGNC gene aliases and catalog names scored 0.842. On two paper-search sets (SciFact,
NFCorpus) it changes nDCG@10 by +0.012 and +0.001. The alias list cost $0.09 to $0.11 per 3,000 terms.

Numbers come from [`RESULTS.md`](RESULTS.md) and `results/g_sweep_dev.json`; Shimmer itself is described in
[`shimmer/RESULTS.md`](../shimmer/RESULTS.md).

## Run it

It needs the `claude` CLI on the path (for Haiku), `model2vec`, `scipy`, access to Hugging Face to download
Shimmer, and the working directory set to this folder, since `recipe.py` imports the experiment's modules.

```bash
python3 recipe.py build corpus.jsonl out/
```

```bash
python3 recipe.py search out/ "IL-1 beta"
```

`corpus.jsonl` holds one document a line: `{"id": ..., "text": ...}`, with an optional `"title"`. `build`
mines the terms, asks Haiku through `claude -p --model haiku` (20 calls for 3,000 terms, 4 at a time), and
writes `out/model` (a model2vec `SparseStaticModel`), `out/overlay.json` (the name groups, their token names
and the chosen settings), `out/index.npz` (the encoded corpus) and `out/ids.json`. Haiku's replies are cached in
`out/raw/`, named by a hash of the prompt and the batch, so a rebuild with the same terms makes no calls.
Aliases shorter than three characters are dropped unless they contain a capital or a digit.

With labelled queries, pass `--queries q.jsonl`, one query a line: `{"query": ..., "relevant": [document
ids]}`. The MSD run below used 115; fewer were not tested. `build` keeps stock Shimmer if no setting beats it.

To reproduce the MSD result, write the catalog and its 115 development queries in this format, then build
from the experiment's term list and its cached Haiku replies:

```bash
python3 recipe.py msd data/
```

```bash
python3 recipe.py build data/msd_corpus.jsonl out/msd --queries data/msd_dev.jsonl --terms overlays/msd/terms.json --raw agent/raw/msd
```

`build` picks the alias list at weight 8, and the saved model scores 0.8639 recall@10 on the 260 test queries,
the experiment's number to four places. `recipe.py msd` needs `shimmer/eval/fetch_msd.py` run first.
Without `--terms` and `--raw`, `build` mines the terms itself and asks Haiku afresh. One such run on MSD cost
$0.108 and gave 804 groups and 0.8618, so Haiku's replies move the score by about 0.002 between runs.

## Build steps

1. **Terms.** Corpus words of three or more characters that the stock tokenizer splits into two or more
   pieces, and hyphenated symbols that contain a digit, two capitals or a Greek letter, found in at least
   `--min-df` documents (default 3). MSD's 1,241 documents give 2,864 terms at `--min-df 2` and 1,643 at 3.
2. **Aliases.** Haiku gets up to `--cap` terms (default 3,000), 150 to a call, each with one sentence from the
   corpus, and replies with the other names it knows for each one (prompt in `agent/PROMPT.md`). The replies are
   merged into groups of at most 8 names. MSD gave 799 groups.
3. **Overlay.** Each group gets one new token in the vocabulary, with weight `g` on its own diagonal and no
   links to other tokens. Matching folds case, hyphens, spaces and Greek letters and takes the longest match up
   to 6 words. A short capitalised name that is also an ordinary word (MET, CAT) matches only as written. The
   group's token is appended after the matched name; the name itself stays in the text.
4. **Weight.** Without labelled queries `g` is 1. With them, `build` tries the alias list alone and the alias
   list plus one-name rows for every remaining term, each at `g` = 0.5, 1, 2, 4 and 8, and keeps the best by
   recall@10.

## Row weight g

The weight decides whether the overlay helps or hurts. Development-query scores by `g`, alias list alone:

| set (dev queries) | stock | 0.5 | 1 | 2 | 4 | 8 |
|---|---|---|---|---|---|---|
| MSD (115), recall@10 | 0.627 | 0.674 | 0.773 | 0.833 | 0.835 | 0.837 |
| SciFact (809), nDCG@10 | 0.711 | 0.715 | 0.722 | 0.704 | 0.662 | 0.622 |
| NFCorpus (324), nDCG@10 | 0.319 | 0.320 | 0.321 | 0.318 | 0.317 | 0.315 |

`g` = 1 is above stock on MSD and SciFact and level with it on NFCorpus, which is why it is the default. On test queries it gives MSD
0.812 (+0.189 [0.158, 0.218], 95% paired bootstrap interval), SciFact 0.700 (+0.012 [0.004, 0.020]) and NFCorpus
0.338 (+0.001 [-0.002, 0.004]). At `g` = 8, the weight MSD prefers, SciFact falls 0.09 below stock and 0.10 below `g` = 1, so set `g` above 1 only
on labelled queries from the target domain.

Rows for every fragmented term, with no aliases, follow the same pattern more sharply: +0.098 on MSD at `g` = 2,
and on SciFact's development queries 0.707 at `g` = 1 against 0.575 at `g` = 8. `build` adds them only when
labelled queries pick them.

## Domains that gain

In these three sets the gain was largest where most queries contain a name from the alias list: 88% of MSD's
test queries, 32% of SciFact's and 10% of NFCorpus's. Three sets do not establish the relation. A log of real queries, with no labels, is enough to measure this before
building. Catalogs searched by gene or analyte names are the measured case; other name-heavy domains with public
synonyms (product names, abbreviation-heavy text) are expected to behave alike but were not tested. Search over papers whose queries use the papers' own words gains little.

The aliases come from what Haiku already knows. On MSD it covered gene and protein names well; internal product codes
or names no public text uses were not tested, and should not be expected to gain as much.

## Options that lost

- **Links from embedding neighbours** (blink-8M or Ettin-17m nearest terms) cost 0.014 and 0.015 recall@10 on MSD
  against term rows alone. A gene
  symbol's nearest neighbours are other genes of its family, which are wrong answers in a catalog.
- **Links from sentence co-occurrence** added 0.020 over term rows on MSD and 0.008 [-0.004, 0.019] over the
  alias list, so `build` leaves them out.
- **Replacing the name with the group token.** The settings search chose appending over replacing for every
  overlay on every set.
- **Fusion with BM25** cost 0.005 on MSD once the alias list was in. Fusion with a late-interaction model
  (`mxbai-edge-colbert-v0-17m`, 0.701 alone on MSD) added 0.004.

Without Haiku, abbreviations mined from "long form (SF)" patterns plus term rows reach 0.760 on MSD, at `g`
picked on labelled queries (`mine.py`).

## Deployment

The overlay is applied twice: to every document when the index is built, and to every query before encoding.
`recipe.py search` does the query side in Python. The browser site search ships only a tokenizer and a weight
table; serving an overlay there would add the name groups (30 to 40 KB of JSON for these sets), the matcher and
the new tokens' weights. That browser port is not built.
