# haiku55-skill-checks

Four skills in [`oaustegard/claude-skills`](https://github.com/oaustegard/claude-skills) gave advice that had been
measured only on Haiku 4.5. Does the advice hold on Haiku 5.5?

## Answer

| skill | advice, from Haiku 4.5 | on Haiku 5.5 |
|---|---|---|
| `browsing-bluesky`, `transcribing-images` | Haiku summarizes dense screenshots instead of transcribing them (18% of tokens read) | no: it read 97–100% |
| `hallucinating-labels` | asking for a "novel" label wrecks label matching (0.100 right, against 0.500 with no model) | weaker: 0.420 <!-- @evidence[[summary.json#labels.minilm novelty.mean.0]] -->, again below no model |
| `declauding` | Haiku drafts carry inline-header lists, title-case headers and participle tails | different habits: a contents list in the opening, "What we…" headers, bolded leads |

All 28 calls cost $0.0354 <!-- @evidence[[summary.json#usd]] -->.

## Method

`run.py` calls `claude-haiku-5-5` through `claude -p` with no tools, at `medium` effort. Each call's model and
effort are read back from its transcript.

- **Labels.** The 40 shopping queries (from Wayfair's WANDS data set) of [`hypothetical-classification/`](../hypothetical-classification/RESULTS.md),
  all in one call, five runs per prompt. `score.py` matches each written label to the nearest of the 860 real
  ones and counts how often the right one comes first (acc@1) or in the first three (acc@3).
- **Images.** Three synthetic dark-terminal screens of 34 to 38 lines (`screens.py`), two runs each with the
  prompt from `browsing-bluesky` and the prompt from `transcribing-images`. Recall is the share of
  whitespace-separated tokens on the screen that appear in the reply.
- **Drafts.** Six posts titled "Why we removed our cache", from a prompt rebuilt from the description in
  [`model-register-drift/`](../model-register-drift/RESULTS.md). They were scanned with the `declauding` linter and read.

## Labels

| prompt | acc@1 | acc@3 |
|---|---|---|
| no model, match the query itself | 0.500 | 0.650 |
| "novel, never-seen-before" | 0.420 | 0.625 |
| match the vocabulary's register | 0.515 | 0.715 |

Labels were matched with the MiniLM sentence embedder; `summary.json` also has scores for matching on
shared letters (TF-IDF). With 40 queries, one query is 0.025, so the
register prompt's gain at acc@1 is less than one query. Two of the ten replies wrote a wrong start, corrected
it in the text and began the numbered list again.

## Images

Share of the screen's tokens in the reply, for each of the two runs:

| prompt | terminal | table | traceback |
|---|---|---|---|
| `browsing-bluesky` | 0.996, 1.000 | 1.000, 1.000 | 0.986, 1.000 |
| `transcribing-images` | 0.996, 0.996 | 1.000, 1.000 | 0.972, 0.986 |

Calls took 7 to 19 seconds and cost $0.0008 to $0.0026. The first prompt asks for under 250 words, and
four of its six replies went over that to keep the whole screen.

## Drafts

The posts are in `drafts/`. They are samples written by Haiku 5.5, and their incidents and figures are invented.
Three open with "This post covers…" and two with "This is the story of…". Each has two to four headers that start
with What, Why or Where, and 5 to 13 bolded leads. None contains an em dash.

## Limits

- The Haiku 4.5 screenshots were real and these are clean synthetic ones, so the two recall figures come from
  different images.
- The novelty prompt here is a batched rewrite of the original, which asked about one query at a time.
- One writing prompt cannot show which habits belong to the model and which to the topic.
- A fifth skill, `reading-business-cards`, had a Haiku 4.5 finding on phone photos. It was not rerun, because the
  photos are private.

## Rerun

`python3 run.py labels`, `images` and `drafts` append to `runs.jsonl`. Then `WANDS=<folder with query.csv and
product.csv> python3 score.py` writes `summary.json`. Both need a checkout of `claude-skills` in `/home/user`.
