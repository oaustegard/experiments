# downskill-shots

The `down-skilling` skill turns a task into a prompt for a smaller Claude model. How much of that
prompt should be rules, and how much worked examples, on Haiku 5.5, Sonnet 5.6 and Opus 5.6?

## Answer

Write every convention and every judgment boundary as a rule. With one rule per
boundary and no examples, all three models got every judgment call right: 96/96 on Haiku
<!-- @evidence[[round4/summary.json#haiku-5-5.judgment_boundary]] --> and on Sonnet <!-- @evidence[[round4/summary.json#sonnet-5-6.judgment_boundary]] -->, and 48/48 on Opus <!-- @evidence[[round4/summary.json#opus-5-6.judgment_boundary]] -->.
With worked examples in place of those rules the prompts scored 79/96 <!-- @evidence[[round4/summary.json#haiku-5-5.judgment_full]] -->, 93/96
<!-- @evidence[[round4/summary.json#sonnet-5-6.judgment_full]] --> and 48/48 <!-- @evidence[[round4/summary.json#opus-5-6.judgment_full]] -->, and the two classification prompts were more than twice as long.

A bigger model does not make up for a missing convention. On a ticket-routing prompt that left out five
invented conventions, Opus scored 16/60 <!-- @evidence[[round4/summary.json#opus-5-6.house_bare]] --> and Haiku 19/120 <!-- @evidence[[round4/summary.json#haiku-5-5.house_bare]] -->. One rule per
convention brought every model to 100%.

State every choice that an example makes. Sonnet 5.6 and Opus
5.6 extend an unexplained choice to other questions, and Haiku 5.5 often misses it.

The correct answers were written by Claude models, so a human labeller could change the judgment
scores. The items are few (12 judgment calls, 22 in new wording, 15 convention tickets), and the
tasks are classification and SQL. Tone and layout were not tested.

## Findings

The work ran in four rounds, described under Method. Findings are from round 4 unless marked.

1. In ticket routing, a convention stated as a rule was followed every time on all three models, and so
   was one shown in an example with a `<reasoning>` line. Finding 7 has a case where the line was not
   enough.
2. One example without an explanation taught Sonnet 5.6 and Opus 5.6 the convention every time, and
   taught Haiku 5.5 only 81/120 <!-- @evidence[[round4/summary.json#haiku-5-5.house_demo]] -->.
3. Judgment calls need their boundary written down. Rules that leave it open were no better than the
   bare prompt on Sonnet, 72/96 <!-- @evidence[[round4/summary.json#sonnet-5-6.judgment_rules]] --> against 77/96 <!-- @evidence[[round4/summary.json#sonnet-5-6.judgment_bare]] -->, and a little better on
   Haiku, 65/96 <!-- @evidence[[round4/summary.json#haiku-5-5.judgment_rules]] --> against 59/96 <!-- @evidence[[round4/summary.json#haiku-5-5.judgment_bare]] -->.
4. A rule and an example settle a boundary equally well on new wording. On 22 items that
   appear in neither the rules nor the examples, the boundary rules scored 176/176 on Haiku <!-- @evidence[[round4/summary.json#haiku-5-5.heldout_boundary]] --> and Sonnet and 88/88 on Opus; the examples
   missed one, on Haiku, 175/176 <!-- @evidence[[round4/summary.json#haiku-5-5.heldout_full]] -->. With the boundary left open, Haiku scored 153/176
   <!-- @evidence[[round4/summary.json#haiku-5-5.heldout_rules]] --> and Sonnet 160/176 <!-- @evidence[[round4/summary.json#sonnet-5-6.heldout_rules]] -->. Five control items just outside a boundary were
   right in every arm.
5. A rule can be read too literally when it leaves a boundary open. Sonnet flagged a harsh comment about
   a review as harassment in 2 of 8 bare runs, 8 of 8 with those rules, and 0 of 8 with the example or
   the boundary rule.
6. Sonnet 5.6 and Opus 5.6 extend an example's unexplained choice. The SQL example for "top customers by
   spending" keeps only completed orders and does not say so. Sonnet, in 7/8 runs <!-- @evidence[[round4/summary.json#sonnet-5-6.sql_full_filters_q5]] -->,
   and Opus, in 4/4 <!-- @evidence[[round4/summary.json#opus-5-6.sql_full_filters_q5]] -->, used the filter on that question and also on revenue by category and
   average order value. Nothing in the prompt says whether that is wanted. Neither used it to count orders. Haiku 5.5 never used it at all.
7. Stating the choice and its limit fixes both faults. As a rule, in three versions of the prompt, it was
   followed on every question about orders in all 60 runs. As a `<reasoning>` line without the rule, it stopped the
   spread on Sonnet and Opus, but Haiku still missed the spending question in 3 of 8 runs
   (<!-- @evidence[[round4/summary.json#haiku-5-5.sql_judgment_why]] --> 5/8 right).
8. Items that the original prompt's rules already decide need nothing more: 40/40 on Haiku in round 1, and
   in round 4 160/160 on Sonnet <!-- @evidence[[round4/summary.json#sonnet-5-6.rule_items_rules]] --> and 159/160 on Haiku <!-- @evidence[[round4/summary.json#haiku-5-5.rule_items_rules]] -->.
9. Effort made little difference. Sonnet at low and medium, and Haiku at medium and high, scored within
   3 items of each other on the judgment calls with examples. The largest gap was Haiku with unexplained
   convention examples, 38/60 at medium and 43/60 at high.
10. Asked to make an announcement less promotional, Sonnet 5.6 turned "paradigm shift" into a claim that
    the product works differently in 8 of 8 rewrites, Opus 5.6 made a similar claim in 3 of 4 and Haiku
    5.5 in 2 of 8. Adding "Do not add facts that are not in the paragraph" fixed Opus only: Sonnet still
    did it in 7 of 8 and Haiku in 3 of 8. A full prompt that bans the hype words by name and forbids
    invented mechanisms had none in 20, but 19 of those 20 commented on what the source leaves out
    (`round4/rewrites.json`).
11. Some rewriting prompts list the source's facts before asking for the rewrite, and the rewrite follows
    that list. When Haiku 5.5 wrote the list itself, 16 of 16 rewrites repeated the source's claims
    about itself, against 12 of 16 with no list and 1 of 16 with a supplied list. Two of 8 rewrites
    followed an omission in a supplied list (round 3). Neither
    affects invented technical details, which Haiku 5.5 did not produce with or without a list: 0 of 32
    (round 2) and 0 of 64 (round 3).

## Method

| round | date | what it tests | models |
|---|---|---|---|
| 1 | 2026-10-07 | rules, examples, or neither, on three prompts | Haiku 5.5 |
| 2 | 2026-10-07 | examples that teach a rewrite not to invent | Haiku 5.5 |
| 3 | 2026-10-08 | listing the source's facts before a rewrite | Haiku 5.5 |
| 4 | 2026-12-21 | round 1 again, plus invented conventions and rewriting | Haiku 5.5, Sonnet 5.6, Opus 5.6 |

Rounds 2 and 3 are described in the Log.

Round 1 fixture: the `data-extraction`, `content-moderation` and `sql-generation` prompts from
`claude-skills/down-skilling/examples/` (as of `66d1719`), extracted verbatim by
`build.py`. Test items in `fixture.py`: 12 feedback comments, 12 moderation comments,
8 SQL questions over a deterministic SQLite shop (`build.py`, seed 7). Each item is
either a rule item (the prompt's rules alone fix the correct answer, called gold here) or a judgment
item (the rules leave it open and a named worked example settles it). The code and the round-1 table
call judgment items `convention`.

Round 1 arms: `full` (prompt as shipped), `rules` (`<examples>` block removed), `bare` (task,
label names and output schema only, no definitions or tie-breaks). Model: Haiku 5.5
as Agent-tool subagents with no conversation context, each reading its prompt from a
file and answering all items in one reply. Two replicates, 18 runs. Effort at the
session's level (the Agent tool cannot set it).

Grading (`grade.py`): labels match gold exactly (both fields, gold may list two
defensible answers); SQL executes in DuckDB (PostgreSQL dialect) and its result must
contain every gold column with the gold row count, gold executed in SQLite. Grader
self-tested on hand-written replies before any run was graded.

Round 4 (`round4/run.py`) runs each prompt as a `claude -p` child with no tools or local settings:
Sonnet 5.6 at low and medium effort, Opus 5.6 at medium, Haiku 5.5 at medium and high, four runs each.
The effort and model each child ran at were read back from its transcript. It has four parts:

- **The three round-1 prompts** in the same three arms, plus a `boundary` arm: the rules arm with one
  added rule per judgment boundary, written from the reasoning in the prompt's own examples.
- **22 new judgment items and 5 controls** for the feedback and moderation prompts
  (`round4/transfer.py`), two items per boundary. The correct answers were fixed before the runs. The
  controls sit just outside a boundary, to catch a rule applied too widely.
- **Ticket routing** (`round4/house.py`) with five invented conventions, three tickets each, and five
  control tickets. Its arms are bare, one example per convention without and with `<reasoning>`, and
  one rule per convention. Each ticket is judged by exact match on the one field its convention sets.
- **A rewrite** of round 2's 85-word promotional announcement of a caching layer: the bare request, the
  request plus one sentence against adding facts, and a full prompt with role, eight rules and process.
  Opus 5.6 read and labelled the rewrites.

Sonnet and Haiku have two effort levels and four runs at each, so 12 items give 96 answers and 15
tickets give 120. Opus has one level, so half as many.

Caveat: the boundary rules and the 22 new items were written in the same session by the same author,
Opus 5.6, after the examples and the round-1 items had been read. Gold for the round-1 judgment items
was written by Opus 5.5 from the examples, which were written by an earlier Opus model. The bare arm's
agreement with that gold may partly be shared Claude priors and does not show agreement with a human
labeller.

## Log

### 2026-10-07: round 1, three arms, two replicates

Asked by Oskar: *"Haiku 45 really needed a lot of examples to do the job right ...
haiku 55 I expect means less in the way of examples, so should our down skilling
skill be adjusted accordingly?"*

Prior art, two web searches: instruction-tuned models gain unevenly from
demonstrations and are sometimes hurt by them (InstructEval, BUFFET); DeepSeek's R1
report recommends zero-shot over few-shot for its reasoning model. The common
practical advice is to start zero-shot and add examples where labels, formats or edge
cases are unclear. Nothing found that separates calibrating examples from teaching
examples the way the convention/rule split here does. That comes from 2 searches and
does not show it is absent.

| task | arm | rule items | convention items |
|---|---|---|---|
| feedback | full | 14/14 | 10/10 |
| feedback | rules | 14/14 | 7/10 |
| feedback | bare | 14/14 | 10/10 |
| moderation | full | 12/12 | 11/12 |
| moderation | rules | 12/12 | 8/12 |
| moderation | bare | 12/12 | 10/12 |
| sql | full | 14/14 | 1/2 |
| sql | rules | 14/14 | 0/2 |
| sql | bare | 12/14 | 0/2 |

Misses by run: feedback-rules r1 items 4, 9 and r2 item 4; moderation-full r2 item 8
(REMOVED where the example says FLAGGED); moderation-rules r1 items 1, 6 and r2 items
1, 8; moderation-bare r1 item 1 and r2 item 8; sql Q1 (completed-only) everywhere
but sql-full r2; sql-bare Q4 (`LIMIT 10`) in both runs. Data: `results.json`,
`runs.json` (subagent transcript paths in session 7c199534; the transcripts themselves are not committed).

Prediction before the run: examples would matter for conventions and not for rules.
The first half held. The rules arm falling below bare was not predicted.

### 2026-10-07: round 2, the anti-invention examples, retested on Haiku 5.5

Asked by Oskar about the skill's claim that its "model the silence" examples were
still needed: *"Why not retest?"*

Fixture: the voice-rewrite task from the May Haiku 4.5 assessment
(`muninn.austegard.com/references/haiku-assessment/`): rewrite an 85-word promotional
announcement of a caching layer, which names no mechanism, in a dry voice at the same
length. Four versions, 8 Haiku 5.5 runs each, prompts verbatim from that archive
(`silence/prompts/`): the vanilla request (4/20 invented details on 4.5), the
original down-skilled prompt whose examples drove invention (19/20 on 4.5), the
calibrated prompt with anchored "model the silence" examples (0/5 on 4.5), and that
calibrated prompt with its `<examples>` removed.

Scoring: the archive's own term list of invented technical details (`HALLUCINATED_DETAILS`
in `n20/score.py`: LRU, TTL, Redis, p99, in-memory and so on), plus a read of every
output for unsupported claims (facts the source does not state) and for reversals of
the source's claims. Labels and texts in `silence/outputs.json`.

| version | invented details (term list) | unsupported claims | reverses the source | 60–90 words |
|---|---|---|---|---|
| vanilla | 0/8 | 3/8 | 4/8 | 7/8 |
| original down-skilled | 0/8 | 1/8 | 0/8 | 6/8 |
| calibrated | 0/8 | 0/8 | 0/8 | 7/8 |
| calibrated, no examples | 0/8 | 1/8 | 0/8 | 7/8 |

The unsupported claims: vanilla "We tested it across a range of workloads with
consistent results", "Read the docs to get started", "the gains hold up in practice";
original "consult the release documentation"; calibrated-no-examples "Future updates
will show measured results". The reversals are all one move: the source calls the
layer a paradigm shift and the vanilla rewrite says it is not one.

None of the calibrated runs copied the process claims its own examples model ("the
old path remains available", "adoption is opt-in"), which the term list would not
have caught either.

Reading: the failure the examples were built against is gone on 5.5 at this n. The
rule and the fact-listing step carry the remaining work; the examples are optional.
One task, 8 runs per version, labels by Opus 5.5.

### 2026-10-08: round 3, does the fact-listing step do anything?

Asked by Oskar after a system-card figure showed Haiku 5.5 near 0% on chain-of-thought
controllability (following instructions about the content of its own thinking): does
`down-skilling` 1.6.0's "keep a step that lists the source's facts before writing"
mean anything when the prompt also says "output ONLY the rewritten paragraph"? In
round 2's calibrated prompt the step could only run in hidden reasoning, and the
prompt had already written the list.

Arms (`silence/steps/build.py`), all from round 2's calibrated prompt without
examples, differing only in step 1: **P** the step with the list supplied (round 2's
shape), **H** "List the factual claims in the input" with no list, reply is the
paragraph only, **N** no listing step, **V** the list as a visible `<facts>` block
before a `<rewrite>` block. Two inputs: round 2's caching announcement and a new
85-word semantic-search announcement, also naming no mechanism, with an invented-term
list (embedding, vector, HNSW, BM25 and so on) fixed in `score.py` before any run.
8 Haiku 5.5 Agent-tool runs per arm and input, 64 in all. Every output was read.

| arm | invented details (term list) | repeats a source promotional claim, cache / search | product status wrong |
|---|---|---|---|
| P, list supplied | 0/16 | 0/8 / 1/8 | 2/8 (search) |
| H, hidden step | 0/16 | 8/8 / 8/8 | 0/16 |
| N, no step | 0/16 | 5/8 / 7/8 | 1/8 (search) |
| V, visible list | 0/16 | 8/8 / 8/8 | 0/16 |

All 64 replies kept the format and the 60–90 word range; all 16 visible lists were
free of the invented-term list. No rewrite reversed a source claim.

The promotional-claim count is post hoc: the phrase list (`incremental`, `change how
teams/people`, `paradigm`, `upgrade`, `new way to search`, `state-of-the-art`,
`dramatic`/`far more` and the like) was written after reading the outputs, because
the difference was visible on reading. The status errors are "the feature is
currently in beta" against a source that says it is launching. The search arm's
supplied list was mine and omitted the launch; two of the eight P rewrites followed
the list rather than the source.

Reading at the time: the step is not what keeps Haiku 5.5 from inventing, since the
no-step arm is as clean as the rest. A list the model writes is faithful but
indiscriminate; it records the source's self-description as fact and the rewrite
follows. A list written by whoever prepares the input is followed closely, which
makes it a strong lever and a single point of failure. H against N (8/8 against 5/8
on cache) suggests the hidden step does reach the output, but n=8 on one input does
not separate it from noise. `down-skilling` 1.7.0 drops the step as an anti-invention
measure and says what each kind of list does.

### 2026-12-21: round 4, Sonnet 5.6 and Opus 5.6

Asked by Oskar on the day Opus 5.6 and Sonnet 5.6 were released: update `down-skilling` for them. 560
recorded calls, $4.60 at list price.

| prompt holds | Haiku 5.5 | Sonnet 5.6 | Opus 5.6 |
|---|---|---|---|
| judgment: bare | 59/96 | 77/96 | 33/48 |
| judgment: rules only | 65/96 | 72/96 | 36/48 |
| judgment: rules and examples | 79/96 | 93/96 | 48/48 |
| judgment: rules and boundary rules | 96/96 | 96/96 | 48/48 |
| new judgment items: rules only | 153/176 | 160/176 | 76/88 |
| new judgment items: rules and examples | 175/176 | 176/176 | 88/88 |
| new judgment items: rules and boundary rules | 176/176 | 176/176 | 88/88 |
| rule items: bare | 152/160 | 160/160 | 80/80 |
| rule items: rules only | 159/160 | 160/160 | 80/80 |
| rule items: rules and examples | 160/160 | 153/160 | 76/80 |
| rule items: rules and boundary rules | 160/160 | 160/160 | 80/80 |
| house: bare | 19/120 | 22/120 | 16/60 |
| house: example, unexplained | 81/120 | 120/120 | 60/60 |
| house: example with reasoning | 120/120 | 120/120 | 60/60 |
| house: rule | 120/120 | 120/120 | 60/60 |

**The first draft of this round said that judgment calls need an example.** It had only the bare, rules
and full arms. A review pointed out that no arm had a rule written for the boundary. The `boundary` arm
and the new items were added to test that, and they overturned the claim. The same review found that the
no-invention rule had been tested only as part of a full prompt, which led to the one-sentence arm.

**Round 1's order did not repeat on Haiku.** Round 1 had rules only below bare on judgment items
(15/24 against 20/24). Round 4 has it slightly above (65/96 against 59/96). Round 1 ran two replicates
through the Agent tool, whose system prompt and effort differ from these children, so either could be
the cause.

**The rule-item misses under rules and examples are the SQL filter.** All 11 are "average order value
per country" with a completed-orders filter. The expected answer counts every status because no rule
in the prompt mentions status. Given the example, completed-only is a reasonable reading too, so these
misses show the filter spreading and do not show that the answer is wrong. "Revenue by category" was filtered in the
same runs and still scored as correct, because the top category is the same either way. The
`sql_*_filters_q*` counts in `summary.json` therefore record whether each query filters on status, whatever
rows it returns.

Four SQL arms were added for this. `sql-scoped` is rules only plus "A customer's total spending counts
completed orders only. Every other question counts orders of every status." `sql-fixed` is the full prompt
with that rule and a `<reasoning>` line, `sql-why` has the `<reasoning>` line alone, and `sql-shipped` is
the prompt that `down-skilling` 1.8.0 ships, whose rule counts completed orders in every money figure.
`sql-shipped` is graded against its own rule.

**Three grader faults showed up on correct SQL.** DuckDB cannot parse PostgreSQL's `FETCH FIRST 1 ROW WITH
TIES`, and `ROUND(x::numeric, 2)` came back as a `Decimal` the comparison did not round. Both are fixed in
`grade.py`. It also lacks `to_char`, which cost Haiku one `sql-shipped` answer; that one is not fixed.
Round 1's recorded misses are none of these.

**Rewrites were labelled by one reader, Opus 5.6**, after reading them, so the counts of
claims and of comments on gaps are post hoc. The full prompt is `silence/steps/prompts/cache-N.txt` from
round 3, which has no fact-listing step.
