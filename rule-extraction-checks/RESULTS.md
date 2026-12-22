# rule-extraction-checks: results

A model can turn a policy document into rules that Z3, a logic solver, checks for contradictions. The model makes
mistakes, and this experiment compares ways of catching them. It is a follow-up to
[`constitution-z3`](../constitution-z3/RESULTS.md), which did this to Claude's constitution. I (a Claude model) wrote
three short policy documents from rules I had listed first (the *known rules*), so output could be scored by program.

A rule says that something must, must not, may or need not be done, and when. For example, "Pip does not bring up an
unpaid balance unless the caller asks about it" becomes *must not mention the debt, unless the caller asks*. A *link*
relates two actions, such as "charging a robot is moving it". Two sentences *clash* when their rules, with the links,
can apply at once and cannot both be followed.

## Answer

**No checking method beat a single pass of the model by a margin this test can measure.** The documents were too easy:
one pass had 282 of 294 rules right.

A *rule meaning* is one duty or permission, such as "must not refill", with all the situations where it holds. A format
without "need not" got 31 <!-- @evidence[[results/report.txt]] --> meanings wrong or extra, against 12 with it. 18 of
the 31 were need-nots that the shorter format has no way to write. The rest were 13 against 12.

The other methods changed one or two sentences, and the same ones recurred in each of the three repeats.

Both counts of rules use known rules that I corrected after seeing the output (see Method).

## Findings

Each document was processed three times, and the figures are totals over the nine runs. An *extraction* is one model
call that turns a document into rules. The methods:

- **Narrow:** one extraction with only must, must not and may.
- **One extraction:** all four kinds of rule. Every method below starts from it.
- **Patch:** a reviewer call lists faulty sentences, and a new call that sees the old rules corrects them.
- **Re-extract:** after the same review, a new call redoes the listed sentences without seeing the old rules.
- **Repeat:** re-extract, then review and redo the changed sentences up to two more times.
- **Situations:** Z3 writes questions such as "battery low, fire alarm on: may the robot charge?". A reader call answers
  from the document alone, and sentences where it disagrees with the rules are redone.
- **Two:** two extractions, and a third call settles the sentences where they differ.
- **Three:** keep what at least two of three extractions agree on.

Sentences *fixed* and *broken* are counted against one extraction. Cost is what the method would cost by itself; methods
share calls, so the column adds to more than the total spent.

| method | rules right (of 294) | meanings wrong or extra | known clashes found (of 48) | other clashes | sentences fixed / broken | cost |
|---|---|---|---|---|---|---|
| narrow | 264 | 31 | 36 | 56 | 6 / 24 | $0.42 |
| one extraction | 282 | 12 | 46 | 55 | 0 / 0 | $0.40 |
| patch | 280 | 14 | 43 | 64 | 3 / 5 | $1.04 |
| re-extract | 285 | 9 | 46 | 64 | 3 / 0 | $0.93 |
| repeat | 285 | 9 | 46 | 64 | 3 / 0 | $1.59 |
| situations | 283 | 12 | 48 | 55 | 1 / 1 | $0.96 |
| two | 285 | 9 | 48 | 58 | 4 / 1 | $0.93 |
| three | 286 | 8 | 48 | 49 | 4 / 1 | $1.18 |

1. **Patch broke more than it fixed mainly because of a formatting slip.** In 3 of its 5 broken sentences, the call
   wrote a rule's own condition as its exception, which cancels the rule. All 3 were one sentence in the permit desk
   document. This says little about how well a model corrects its work. (`results/raw/permits/`)
2. **The reviewer found few wrong sentences.** One extraction had 10 sentences wrong; the reviewer listed 29, including
   3 of those. The situations reader listed 39, including 6. Sentences where two extractions differed numbered 12,
   including 5. Many of the reviewer's complaints were about links, which this count does not score.
3. **Rejecting links the document never states would lose clashes that look real.** Keeping only links the model could
   tie to a sentence removed all 55 "other" clashes and no known one. All 55 came from the robot document, mostly from
   links such as "docking is moving". I judge those true, but I had left them out of the known rules.
4. **Repeating the review did not converge.** In all nine runs the last review still listed a sentence.
5. **Without my corrections to the known rules**, one extraction had 290 of 318 rules right, three 292, patch 288 and
   narrow 267. One extraction, two and three each found 48 of 60 clashes. (`results/report.txt`)

## Method

- `gold.py`: 105 sentences across a clinic phone line, a robot fleet and a permit desk, each with its known rules,
  built to include exceptions, "only if", need-nots and limits placed in other sentences.
- `run.py`: every model call is a headless `claude -p` with no tools and the session's default effort, so no call could
  see the known rules. All used one model. 123 calls, $3.75. `rules.py` parses, runs Z3 and scores.
- Correction of the known rules (`rules.adjust`): where the nine extractions agreed against them, I dropped a redundant
  "may" or "need not" from both the known and extracted rules, added an exception to one permission and removed one duty I had over-read.
  `audit.py` lists the disagreements.

Replies are in `results/raw/`; `python3 run.py --model <m>` reuses them (`<m>` is any model name `claude` accepts).

Limits:

- I wrote the documents, the rules and the scoring.
- The instructions quote phrases the documents use to restrict a rule ("that permission is withdrawn" is from the
  clinic one), and every call was given the names of the situations and actions to use. Both make extraction easier
  than on a real document.
- Patch, re-extract, repeat, situations and two keep the first extraction's links, so they cannot fix a wrong link.

## Log

- 2026-12-22: the first pass used `|` to separate fields, which collides with "or"; changed to `;`, and told the
  extractor that "should" is a must, before any scored run.
- 2026-12-22: the run stopped twice with a segmentation fault from running Z3 in threads; switched to processes.
