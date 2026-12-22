# rule-extraction-checks: results

A model can read a policy document and write out its rules (must, must not, may, or need not do something, and when).
Z3, a logic solver, then lists the *clashes*: two sentences whose rules apply at once and cannot both be followed. The
model makes mistakes when it writes the rules, and this experiment compares ways of catching them. It follows
[`constitution-z3`](../constitution-z3/RESULTS.md), which ran Z3 on Claude's constitution.

For example, "Pip does not bring up an unpaid balance unless the caller asks about it" becomes *must not mention the
debt, unless the caller asks*. A *link* relates two actions, such as "charging a robot is moving it", and some clashes
exist only through one.

I (a Claude model) wrote policy documents from rules I had listed first, the *known rules*, so a program could score
each result. I used two Claude models, called *larger* and *smaller* here.

## Answer

**No method of checking made the rules much more accurate.** The clearest test is the smaller model on the harder
documents. One pass got 36 of 180 duties and permissions wrong or extra, and the best repair method, picked after seeing
the results, left 29. <!-- @evidence[[results/hard/report.txt]] -->

Comparing two passes, or testing the rules on situations written by Z3, flagged more of the wrong sentences than a
reviewing model did: 22 and 21 of 36, against 7. They also flagged far more sentences, 57 and 104 against 18. A flag
from the comparison was right as often as the reviewer's, and a flag from the situations half as often. So they are
useful if you can afford to read more flags.

The larger model got only 4 of 180 wrong on those documents, too few to compare methods.

These are small numbers from documents, known rules and scoring that are all mine. A third of the 36 wrong sentences come
from the model missing one line in one document.

## Findings

### The methods

One *pass* is one model call that turns a whole document into rules. Every method below starts from one pass.

- **Patch:** a reviewer call lists faulty sentences, and a new call that sees the old rules corrects them.
- **Re-extract:** after the same review, a new call redoes the listed sentences without seeing the old rules.
- **Repeat:** re-extract, then review and redo the changed sentences up to two more times.
- **Situations:** Z3 writes questions such as "battery low, fire alarm on: may the robot charge?". A reader call answers
  from the document alone, and sentences where it disagrees with the rules are redone.
- **Two:** two passes, and a third call settles the sentences where they differ.
- **Three:** keep what at least two of three passes agree on.

A *meaning* is one duty or permission, such as "must not refill", with all the situations where it holds. A *false
clash* is one the known rules do not contain.

### Harder documents

Three documents of 52 to 63 sentences, with defined terms built on other terms and closing amendments that each change
earlier rules. Each model ran each document twice, and figures are totals over those six runs.

| method | smaller: wrong or extra (of 180) | smaller: clashes found (of 74) | smaller: false clashes | larger: wrong or extra | larger: clashes found |
|---|---|---|---|---|---|
| one pass | 36 | 45 | 10 | 4 | 55 |
| patch | 37 | 45 | 0 | 4 | 55 |
| re-extract | 34 | 45 | 8 | 3 | 55 |
| repeat | 33 | 45 | 9 | 3 | 55 |
| situations | 29 | 46 | 7 | 2 | 57 |
| two | 31 | 44 | 5 | 2 | 57 |
| three | 34 | 44 | 8 | 2 | 58 |

1. **One missed amendment accounts for about 12 of the 36 wrong sentences.** It says samples from another institute
   count as infectious. Without that cluster the comparison and the situations flagged 16 and 14 of the rest, and the
   reviewer still 7. (`results/raw/hard-small/`)
2. **Patching removed all 10 false clashes and lost no known one.** All 10 came from one document, as the same five
   sentence pairs in both runs, and the other counts did not improve. (`results/hard/scores_hard-small.json`)
3. **Some counted errors are defensible readings**, in both models. For example, "not out of hours" was read as a
   prohibition where my rule only lifts the duty.
4. **The larger model missed 19 known clashes,** some because it did not state a link no sentence gives, such as
   "quarantining a sample rules out releasing it". Keeping only links that came with a sentence number cut the 55 found
   to 47. (`results/hard/scores_hard.json`)

### Short documents

A first round used three documents of 34 to 36 sentences, three runs each, with the larger model only. One pass had 282
of 294 rules right, so there was little to fix. Of the 10 sentences it had wrong, the reviewer flagged 3, the
comparison 5 and the situations 6. These figures use known rules I corrected after seeing the output; uncorrected, the
counts were 3, 6 and 9 of 26. (`results/report.txt`)

A format with only must, must not and may got 31 meanings wrong or extra against 12 with "need not". 18 of the 31 were
need-nots that it has no way to write.

## Method

- `gold.py` and `gold_hard.py` hold the documents and known rules. `rules.py` parses the output, runs Z3 and scores.
- `run.py` (short documents) and `run_hard.py` (harder ones) make every call a headless `claude -p` with no tools, so no
  call could see the known rules. Replies are saved in `results/raw/`, and a rerun reuses them.
- Short documents: where all passes agreed against a known rule, I corrected some (`rules.adjust`, `audit.py`), which
  favours methods that agree with the majority. The instructions also quoted phrases the documents use.
- Harder documents: I ran trial passes with the larger model (`results/hard/pilot*.txt`), fixed wording and known rules
  where my text was ambiguous, and committed them before comparing any method. This may lean them toward that model's
  readings.
- Every pass was given the names of the situations and actions to use, which makes it easier than on a real document.
- All methods except "three" keep the first pass's links.
- Cost: $3.75 for the short round and about $5.50 for the harder one.

## Log

- 2026-12-22: the first pass used `|` to separate fields, which collides with "or"; changed to `;`, and told the
  extractor that "should" is a must, before any scored run.
- 2026-12-22: the run stopped twice with a segmentation fault from running Z3 in threads; switched to processes.
- 2026-12-22: in the first trial of the harder documents, most of the larger model's "errors" were my ambiguous wording.
  With that fixed it was nearly perfect again, so I added the amendments and ran the smaller model too.
