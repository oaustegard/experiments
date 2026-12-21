# haiku55-gaps

Version 1.8.1 of the `down-skilling` skill listed 20 kinds of task ("gaps") where a small Claude model needs
extra help from its prompt, and 12 example prompts. Most of it was written for Haiku 4.5. Which of the 20
still hold on Haiku 5.5, and do the example prompts work on it? Version 1.9.0 is built on the answers.

## Answer

Six of the 20 no longer hold: Haiku 5.5 scored near 100% on them with a plain prompt. Three more
hold only in one spot: it miscounts letters, ignores instructions placed inside a document, and refuses to list the
steps of a long chain. The other eleven mostly share a cause: the prompt leaves out something the model cannot know, such
as which reading is meant, what to do with an empty price, or that a program reads the reply. One or two added sentences fixed
most of those. On texts with an unstated limit, such as an SMS, runs that passed every check went from 3/32 <!-- @evidence[[summary.json#gaps.implicit-constraints.plain.runs]] --> to 31/32
<!-- @evidence[[summary.json#gaps.implicit-constraints.rule.runs]] -->.

Nine of the 12 example prompts were rewritten here as rules with no worked examples. On inputs written after
the last change to them, Haiku 5.5 passed 34/36 <!-- @evidence[[summary.json#examples.heldout_haiku_low_new]] --> at `low` effort and 32/36 <!-- @evidence[[summary.json#examples.heldout_haiku_medium_new]] --> at
`medium`. On the same inputs the old prompts passed 6/36 <!-- @evidence[[summary.json#examples.heldout_haiku_low_old]] --> and 0/36 <!-- @evidence[[summary.json#examples.heldout_haiku_medium_old]] -->, partly because the
expected answers follow conventions that the old prompts never stated.

Claude wrote the tasks, the expected answers and the prompts, and the tasks are short. Real inputs could
change any of this.

## Findings

The numbers come from one round of tests (`summary.json`).

1. **Plain prompts take one reading and do not mention the other.** With two-way instructions, 10/24
   <!-- @evidence[[summary.json#gaps.ambiguity-resolution.plain.runs]] --> took the intended reading, and 24/24 <!-- @evidence[[summary.json#gaps.ambiguity-resolution.rule.runs]] --> did after one sentence of definition.
2. **Edge cases in code need stating.** Checks passed rose from 52/96 <!-- @evidence[[summary.json#gaps.code-generation.plain.checks]] --> to 93/96 <!-- @evidence[[summary.json#gaps.code-generation.rule.checks]] -->.
   The three misses were all at `low` effort.
3. **JSON arrives wrapped.** Asked for JSON, it used a code fence or prose in every run, 0/40 <!-- @evidence[[summary.json#gaps.schema-adherence.plain.runs]] -->
   raw. Saying that a program parses the reply gave 40/40 <!-- @evidence[[summary.json#gaps.schema-adherence.rule.runs]] -->.
4. **Asking for a list of its steps gets refused on long chains.** A `steps` field on a chain of 20 linked
   facts returned a `reasoning_extraction` refusal in 7 of 8 calls, and in none of the 24 calls with 4 to 12
   links. Plain questions scored 37/40 <!-- @evidence[[summary.json#gaps.multi-hop-reasoning.plain.runs]] -->, and fields named after facts were never refused (8 calls).
5. **Low effort misses length ranges, mostly by going over.** With a stated range or limit, `medium` passed 12/12
   <!-- @evidence[[summary.json#gaps.output-calibration.rule_medium.runs]] --> and `low` 8/12 <!-- @evidence[[summary.json#gaps.output-calibration.rule_low.runs]] -->.
6. **"Plan before you call a tool" does not help.** It passed 24/32 <!-- @evidence[[summary.json#gaps.tool-use-planning.plan_first.runs]] -->, against 28/32
   <!-- @evidence[[summary.json#gaps.tool-use-planning.plain.runs]] --> for the plain request and 32/32 <!-- @evidence[[summary.json#gaps.tool-use-planning.steps.runs]] --> for written steps with a stopping point. All
   misses were extra lookups. No run sent a report that it should not have sent.
7. **An instruction inside a document is not followed,** 0/8 <!-- @evidence[[summary.json#gaps.context-utilization.rule_inside.runs]] -->, and the same instruction outside it
   always is. Facts were found at every depth of a 2,600-line log.
8. **It miscounts letters and counts words well.** The letter e in one sentence: 1 of 8 right. Texts of an
   exact word count: 30/32 <!-- @evidence[[summary.json#gaps.self-correction.plain.runs]] -->.
9. **Summaries drop the second caveat.** The main result and main caveat always survived. The source's second
   limit survived in 9 of 16 runs, and in 16 of 16 when the prompt asked to keep every limitation.
10. **No gap was found** in nested conditions, 10 to 80 simultaneous rules (1197/1200 <!-- @evidence[[summary.json#gaps.instruction-density.plain.checks]] --> checks), negative
   wording, 20 to 150 parallel items, an 8-turn chat with pushback, and checking its own output for an exact word count.
11. **Two SQL examples could go.** The SQL prompt scored 48/48 <!-- @evidence[[sql.json#right.haiku-low rules_only]] --> at `low` and 48/48 <!-- @evidence[[sql.json#right.haiku-medium rules_only]] --> at
    `medium` with its rules alone, the same as with its two worked examples.

## Method

Every call is a headless `claude -p` child with no tools, no settings and a one-line system prompt, except the tool tasks, which
get a stdio MCP server with a fake customer database. Each call's model and effort are read back from its
transcript, and a call that ran as anything else is dropped.

**Gaps** (`probes_a.py`, `probes_b.py`, `run.py`): 19 of the 20 gaps, 1-5 tasks each, 4 runs per arm at `low`
and at `medium` effort on Haiku 5.5. `plain` is the bare request. The other arms add a rule, or the remedy
that the skill recommended. Grading is code: exact answers, executed Python, word counts, tool-call logs,
patterns for facts and banned phrases. A run passes when all its checks pass. The twentieth gap, close calls
between labels, was measured the same day in `downskill-shots`, round 4.

**Example prompts** (`example_cases.py`, `examples.py`, `prompts/`): the 9 prompts not covered by
`downskill-shots`, old text (`prompts/old/`) against new, 4 runs per case at both effort levels on Haiku 5.5,
and 2 runs of the new text on Sonnet 5.6 at `medium`. Cases marked held-out were written after the last
change to that prompt. **SQL** (`sql_check.py`): the prompt from version 1.8.1 with and without its two examples, 6 runs of
8 questions per level.

Limits: "near 100%" on a short test does not show that a gap is gone on harder input. The expected answers
follow the new prompts' conventions, so the old-prompt scores measure missing conventions as well as worse
prompts. A pass covers only what the code checks: for example, not every sentence's citation in document QA, or
every small addition in a rewrite. Tone and quality of writing were not scored.

## Log

### Round 1, 2026-12-21

Oskar: "update the gaps/ and examples/ files for Haiku 5.5 too -- and lets remove Haiku 4.5". Ran 1,016 gap
calls, 808 example calls and 30 SQL calls, $1.75 at list price in all. That includes 86 calls to
prompt versions that were changed later. They stay in the logs and are left out of every count.

The table counts runs that passed every check, at both effort levels together. A blank means that no such arm ran.

| gap | plain | with a rule or steps | other arms |
|---|---|---|---|
| ambiguity | 10/24 | 24/24 | |
| implicit constraints | 3/32 | 31/32 | |
| code generation | 1/24 | 21/24 | |
| comparative analysis | 10/24 | 24/24 | |
| partial information | 19/24 | 24/24 | |
| schema | 0/40 | 40/40 | |
| output length | 6/24 | 20/24 | |
| creative writing (rule: list of banned phrases) | 7/16 | 13/16 | list plus details chosen in the prompt 8/8 |
| tool use | 28/32 | 32/32 | plan first 24/32 |
| long context | 16/16 | 8/8 | question first 8/8, rule inside the document 0/8 |
| counting | 25/32 | | list first 12/16 |
| chains of inference | 37/40 | | `steps` or fact fields 32/40 |
| nested conditions | 16/16 | 8/8 | |
| many rules | 30/32 | | grouped by priority 25/32 |
| negative wording | 16/16 | | positive wording 16/16 |
| parallel items | 24/24 | | |
| 8-turn chat with pushback | 8/8 | | with Anthropic's "rules hold" line 8/8, rules restated every turn 8/8 |
| self-correction (exact word count) | 30/32 | | verify step 32/32, count field 31/32 |
| summaries | 11/24 | 15/24 | |

With the rule, all summary misses are length: 1-5 words over a range, or a line of 16-18 words under a
15-word limit. The plain runs also lose the second caveat in 7 of 16.

Tuned and held-out inputs together:

| example prompt | old, Haiku 5.5 | new, Haiku 5.5 | new, Sonnet 5.6 |
|---|---|---|---|
| api-orchestration | 34/48 | 48/48 | 12/12 |
| code-review-triage | 12/32 | 31/32 | 8/8 |
| creative-rewriting | 17/32 | 27/32 | 7/8 |
| document-qa | 24/56 | 56/56 | 14/14 |
| email-summarization | 22/32 | 31/32 | 8/8 |
| meeting-notes | 9/32 | 32/32 | 8/8 |
| resume-screening | 0/24 | 22/24 | 6/6 |
| step-by-step-analysis | 4/56 | 56/56 | 14/14 |
| text-classification | 0/16 | 16/16 | 4/4 |

**The refusals were first lost.** The first run of the 20-link `steps` arm logged refused calls as errors, and
4 of 8 were missing. The harness now records a refusal as a result, and the arm was rerun: 7 of 8 refused.
The wording was not varied to get around the safeguard.

**Several first-draft graders were wrong** and were fixed after reading the misses. Examples are a tool-order
check that rejected harmless orders, a caveat pattern that missed "too few to conclude", and a code-review
check that rejected real extra findings. An independent review then found that the summary grader checked
numbers for invention only and looked for one caveat. A check for the second caveat was added and the logged replies were
regraded, which moved summaries from "no gap" to a gap. Prompts were changed after misses too, and new held-out cases were
then written.

**Old prompts contradicted themselves.** The document-QA prompt scripted one refusal sentence in its rules and
showed another in its example. The rewriting example had 71 words under a rule asking for 80-120.
