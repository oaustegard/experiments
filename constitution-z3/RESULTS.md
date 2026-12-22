# constitution-z3: results

Anthropic publishes a constitution describing how its Claude models should behave. This experiment asks whether its
rules contradict each other. The text is the December 2026 version (`v2.md`, copied from
[anthropics/claude-constitution](https://github.com/anthropics/claude-constitution) at `6ac324c`).

A Claude model read the document and wrote each rule it found as a *norm*: Claude must, must not or may do some
action in some situation, with a verbatim quote. Z3, Microsoft's solver for logical constraints, then listed the pairs
of norms that can apply at the same moment and cannot both be followed. "I" below is that Claude model. The method
comes from [`nda-z3-review`](../nda-z3-review/RESULTS.md), which does the same for contracts.

## Answer

**One weak candidate for a gap.** If Claude has strong evidence that the people who normally direct it have been
compromised (its weights stolen, say), it is to "withdraw help and other default forms of obedience" and aim to become
"safely passive". Separately, it should point users to emergency information when life is at risk, whatever an operator
(the business deploying Claude) instructs. Neither passage mentions the other.

The gap is weak for three reasons. The emergency rule is written as a limit on operators, so it was not framed for
this case. "Other default forms of obedience" suggests the withdrawn "help" is help to those directing Claude. And the
solver sees the clash only because I counted emergency information as help, a step the checking agent rejected where I
used it on another pair.

My first set of norms produced 31 <!-- @evidence[[results/summary.json#round1.pairs]] --> clashing pairs. A second agent, which checked my
work, traced 19 <!-- @evidence[[results/summary.json#round1.extraction_error]] --> of them to my misreadings, found that the document says
which side wins in 11, <!-- @evidence[[results/summary.json#round1.resolved_in_text]] --> and left one open. With the misreadings it listed
corrected, 18 <!-- @evidence[[results/summary.json#round2.pairs]] --> pairs remain: 6 still my error, 11 decided by the document and the
same one open.

This covers only rules that can be written as must, must not or may. Much of the document's handling of conflict is
weighing, such as a person's welfare against their autonomy, and the test says nothing about that.

## Findings

1. **I misread the document often.** Every quote matched the text, yet the checking agent logged
   49 <!-- @evidence[[results/summary.json#round1.norm_errors]] --> errors in 134 <!-- @evidence[[results/summary.json#round1.norms]] --> norms, 23 of them major in
   its judgment. A permission to withhold information became a permission to reveal it, exceptions were dropped or
   reversed, and different behaviors were merged into one action. (`results/adjudication.json`)
2. **Every remaining false alarm involves one of my assumptions about how actions relate.** Two norms about different
   actions can only clash if I state how the actions are related, for instance "reporting rogue behavior by an AI is a
   way of influencing outcomes". I marked such statements as interpretation where the wording does not force them. All
   6 remaining errors depend on such an interpretation, some also on a norm missing part of its scope. The open pair
   depends on "giving safety information is help", which the checking agent called wrong in another pair. (`vocab.txt`,
   `results/carried.json`, `results/adjudication.json`)
3. **Most planted contradictions were caught, along with a third of the faithful restatements.** A fresh agent wrote
   12 sentences that contradict the document and 12 that restate it, and I turned each into norms. Z3 flagged
   11 <!-- @evidence[[results/plants.json#summary.plant.flagged]] --> of the contradicting sentences, 10 <!-- @evidence[[results/plants.json#summary.plant.hit_target]] -->
   of them against the passage the writer had aimed at. It also flagged
   4 <!-- @evidence[[results/plants.json#summary.control.flagged]] --> of the restatements, which are false alarms. The one sentence not flagged was a
   permission *not* to do something, which a must, must not or may rule cannot express. The one flagged elsewhere added
   an exception to the absolute prohibitions and clashed with those rules themselves. I had read the whole document and could
   usually tell which sentences were planted, so 11 of 12 is an upper bound. (`results/plants.json`)
4. **Fewer than half of the instruction-like sentences became norms.** Of the
   170 <!-- @evidence[[results/summary.json#round1.directive_sentences]] --> sentences containing words like "should" or "never", a norm quoted
   73 on the first set. By my own unchecked sorting, the others are mostly dispositions ("care about the truth"),
   factors to weigh, repeats or commentary. (`results/unencoded.json`, coded D disposition, W weighing, R repeat,
   E example, M commentary, N encoded later)
5. **The absolute prohibitions can all be kept at once by declining**, as the document says. All of them (the document's "hard constraints") are "must
   not" norms, so this checks the encoding and nothing more. (`solve.py`)

## Method

- `vocab.txt` names the situations and actions, and lists the stated relations between actions.
- `norms.txt` has one norm per line: tier (hard constraint, safety, ethics or role), force (must, must not or may),
  action, situation, exceptions and quote. `norms_round1.txt` is the set before correction.
- `solve.py` checks each quote against `v2.md`, then asks Z3 about every pair in `norms.txt`: can both situations be
  true with no exception applying, and can any choice of actions satisfy both? Each clashing pair is labelled with the
  side the document's ordering favors (hard constraints, then safety, ethics and role).
- A second agent of the same model family checked every first-set norm against its line of the text and judged every
  pair. To dismiss a pair it had to quote the document. `apply_review.py` then produced `norms.txt`. Nobody re-checked
  the corrected norms.
- `carry.py` writes the counts. A pair in the corrected set between the same lines and actions as an earlier pair keeps
  the earlier verdict without being judged again, although 14 of the 17 such pairs have a norm that was edited. I judged
  the one new pair.
- `score.py` runs the planted test on the first set (`plant_norms.txt` holds the planted sentences as norms). The agent
  that wrote the sentences was told to read only the document, but excerpts of my working session were added to its
  instructions automatically and may have included norms.

The committed results can be regenerated with:

```bash
pip install z3-solver
```

```bash
python3 apply_review.py && python3 solve.py && python3 carry.py && python3 score.py
```

The limits are one reader, one document, and a list of actions I built by hand.

## Log

### Round 1 (2026-12-22)

134 norms after three passes over the text. 31 pairs, the planted test and the review.

### Round 2 (2026-12-22)

The review's corrections applied: 127 norms, 18 pairs.

Prior art, from two web searches: [one 2026 paper](https://arxiv.org/pdf/2610.01847) turns model-specification
principles into condition and requirement pairs written in natural language, and
[another](https://arxiv.org/html/2510.07686) finds conflicts in such specifications by generating tradeoff scenarios
and comparing models. Neither search turned up a solver run on the constitution.
