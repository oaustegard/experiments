# rule-extraction-checks: results

A model can turn a policy document into rules (Claude must, must not, may, or need not do X when Y), and Z3, a logic
solver, can then list the rules that clash. The extracting model makes mistakes. This experiment compares ways of
catching them, following [`constitution-z3`](../constitution-z3/RESULTS.md). I (a Claude model) wrote three short
policy documents from known rules, so every extraction could be scored against those rules.

## Answer

**No checking method beat a single extraction by a margin this test can measure.** The documents were too easy: one
extraction already had 282 of 294 rules right after I corrected my known rules.

A *rule meaning* is one duty or permission (say, "must not refill") together with the situations where it holds.
With only must, must not and may in the format, 31 <!-- @evidence[[results/report.txt]] --> meanings were wrong or extra,
against 12 with "need not" added. 18 of the 31 are need-nots the narrow format cannot express, so the gain is the
obvious one: the format can then say them. On everything else it was 13 against 12.

Reviewing and re-checking moved a few sentences. Each "3 fixed" or "5 broken" below is one or two sentences recurring
across three repeats.

Most extra clashes came from links between actions that my known rules do not state, such as "docking is moving". Most
of those links plainly hold, so my list of 48 known clashes is incomplete.

## Findings

Each of three documents was processed three times, and figures are totals over the nine runs. An *extraction* is one
model call that turns a document into rules. A *clash* is two sentences whose rules apply together and cannot both be
followed. "Fixed / broken" counts sentences changed relative to one extraction. Re-checked methods send flagged
sentences to a new call that does not see the old rules, except "extractor patches", where the new call does.

| method | rules right (of 294) | wrong or extra meanings | known clashes found (of 48) | other clashes | sentences fixed / broken | cost |
|---|---|---|---|---|---|---|
| must / must not / may only | 264 | 31 | 36 | 56 | 6 / 24 | $0.42 |
| one extraction | 282 | 12 | 46 | 55 | 0 / 0 | $0.40 |
| review, extractor patches | 280 | 14 | 43 | 64 | 3 / 5 | $1.04 |
| review, re-extract flagged | 285 | 9 | 46 | 64 | 3 / 0 | $0.93 |
| same, up to two more rounds | 285 | 9 | 46 | 64 | 3 / 0 | $1.59 |
| solver-written test situations | 283 | 12 | 48 | 55 | 1 / 1 | $0.96 |
| two extractions, third call settles differences | 285 | 9 | 48 | 58 | 4 / 1 | $0.93 |
| majority of three extractions | 286 | 8 | 48 | 49 | 4 / 1 | $1.18 |

1. **Against my uncorrected rules** one extraction had 290 of 318 rules, majority of three 292, self-patching 288 and
   the narrow format 267. One extraction, settled differences and majority all found 48 of 60 clashes, and the last two
   fixed 4 sentences and broke 3. (`results/report.txt`)
2. **Patching did worse through a format slip.** 3 of its 5 broken sentences are the same permit sentence, where the
   patch call wrote the rule's own condition into its exception field and so cancelled it. This is not evidence about
   how well a model corrects itself. (`results/raw/permits/`)
3. **The reviewer found few of the wrong rules.** It flagged 29 sentences, 3 of them among the 10 one extraction had
   wrong. Many of its flags were about links, which this score ignores. Z3 can also write out situations ("battery low,
   fire alarm on: may the robot charge?") for a reader who sees only the document. Disagreements between that reader and
   the rules found 6 of the 10 with 39 flags, and disagreement between two extractions found 5 with 12.
4. **Requiring a quoted sentence for every link would drop clashes that look real.** Doing so removes all 55 other
   clashes and no known one. All 55 are in the robot document, and my known clashes there all had stated links.
5. **The repeated review never settled.** The second extra round still flagged something in all nine runs.

## Method

- `gold.py`: 105 sentences across a clinic phone line, a robot fleet and a permit desk, each with its known rules,
  built to include exceptions, "only if", need-nots and limits placed in other sentences.
- `run.py`: every model call is a headless `claude -p` with no tools and the session's default effort, so no call could
  see the known rules. All used one model (the session's Sonnet-family alias). 123 calls, $3.75. `rules.py` parses, runs Z3 and scores.
- "Review, extractor patches" is a fresh call given the old rules and the findings, standing in for self-correction.
- Correction of the known rules (`rules.adjust`): where the nine extractions agreed against them, I dropped a redundant
  "may" or "need not" from both sides, added an exception to one permission and removed one duty I had over-read.
  `audit.py` lists the disagreements.

Replies are in `results/raw/`; `python3 run.py --model <m>` reuses them.

Limits:

- I wrote the documents, the rules and the scoring.
- The instructions quote limit phrases that the documents use, including "that permission is withdrawn" from the clinic
  one, and every call got the list of situations and actions. Both make extraction easier than on a real document.
- Methods other than the narrow format and the majority vote keep the first extraction's links.

## Log

- 2026-12-22: the first pass used `|` to separate fields, which collides with "or"; changed to `;`, and told the
  extractor that "should" is a must, before any scored run.
- 2026-12-22: the run stopped twice with a segmentation fault from running Z3 in threads; switched to processes.
