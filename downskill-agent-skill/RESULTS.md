# downskill-agent-skill

An agent skill is a folder of instructions that a model reads when a request matches it. Can a stronger model make a skill
work for a cheap one, by reading the cheap model's failed attempts and editing the skill? The question comes from
[acumen](https://arxiv.org/abs/2612.27552) (Badia-i-Mompel et al., 2026), which optimized skills for a Python package this way, with Claude Fable 5.1 and GPT-6 Astra as editors
and over several rounds. This is a smaller test with a cheaper editor and one round, and it does not reproduce the paper. The cheap model is Claude Haiku 5.5.
The editor is Claude Opus 5.6, following the
[`down-skilling`](https://github.com/oaustegard/claude-skills/tree/main/down-skilling) instructions for writing prompts for smaller
models. The method is packaged as a script in the [`optimizing-skills`](https://github.com/oaustegard/claude-skills/tree/main/optimizing-skills) skill.

The test case is the text format of [Tiny Little Office](https://tinylittleoffice.com), a browser office suite whose
documents are Markdown with additions. The app ignores most mistakes without a message and leaves that part undrawn. Two skills for
it were tested, one written by Claude Sonnet 5.6 and one by Haiku. Effort (`low`, `medium`, `high`, `xhigh`) is Claude
Code's setting for how much a model thinks.

## Answer

Yes, on this format. With the skills as first written by Sonnet and by Haiku, Haiku at `high` effort passed 10 of 18 <!-- @evidence[[results/scores.json#sonnet_written.haiku_high.held_out.passed]] --> and 12 of 18 <!-- @evidence[[results/scores.json#haiku_written.haiku_high.held_out.passed]] --> runs on
held-out requests, which neither the authors nor the editor had seen. After one round of editing it passed 15 of 18 <!-- @evidence[[results/scores.json#sonnet_written_downskilled.haiku_high.held_out.passed]] --> and 17 of 18 <!-- @evidence[[results/scores.json#haiku_written_downskilled.haiku_high.held_out.passed]] -->. At `xhigh` effort it
passed 18 of 18 <!-- @evidence[[results/scores.json#sonnet_written_downskilled.haiku_xhigh.held_out.passed]] --> and 17 of 18 <!-- @evidence[[results/scores.json#haiku_written_downskilled.haiku_xhigh.held_out.passed]] -->. Without a skill, neither Haiku nor Sonnet passed any of its six runs.

A Haiku run with the revised Sonnet-written skill cost $0.005 <!-- @evidence[[results/scores.json#sonnet_written_downskilled.haiku_high.held_out.cost_per_run_usd]] -->. Sonnet at `low` effort with the skill as first written cost
$0.094 <!-- @evidence[[results/scores.json#sonnet_written.sonnet_low.held_out.cost_per_run_usd]] --> and passed 10 of 12 <!-- @evidence[[results/scores.json#sonnet_written.sonnet_low.held_out.passed]] -->. One round of editing by Opus cost about $1.17 <!-- @evidence[[results/authoring.json#opus_low_downskills_sonnet_written.cost_usd]] -->, plus about $0.10 for the
twelve practice attempts it read.

The 18 runs are three tries at each of six requests, of the same kinds as the practice ones. No skill was revised without
the failed attempts for comparison. Sonnet was not tested with the revised skills.

## Findings

1. **Extra effort did not help Haiku with the skills as first written.** It scored the same at `high`
   and `xhigh`: 10 of 18 <!-- @evidence[[results/scores.json#sonnet_written.haiku_xhigh.held_out.passed]] --> and 12 of 18 <!-- @evidence[[results/scores.json#haiku_written.haiku_xhigh.held_out.passed]] -->. (Rounds 2 and 3)
2. **Both skills grew.** The Sonnet-written one started shorter, at 1,806 words <!-- @evidence[[results/authoring.json#words.sonnet_written]] -->,
   and grew to 2,316 <!-- @evidence[[results/authoring.json#words.sonnet_written_downskilled]] -->. The Haiku-written one grew from 4,116 <!-- @evidence[[results/authoring.json#words.haiku_written]] --> to 4,824 <!-- @evidence[[results/authoring.json#words.haiku_written_downskilled]] -->. (Round 3)
3. **The revised skills made each run cheaper, although they are longer.** Haiku at `high` went from $0.0096 <!-- @evidence[[results/scores.json#sonnet_written.haiku_high.held_out.cost_per_run_usd]] --> to
   $0.0050 <!-- @evidence[[results/scores.json#sonnet_written_downskilled.haiku_high.held_out.cost_per_run_usd]] --> a run with the Sonnet-written skill, and from $0.0079 <!-- @evidence[[results/scores.json#haiku_written.haiku_high.held_out.cost_per_run_usd]] --> to $0.0064 <!-- @evidence[[results/scores.json#haiku_written_downskilled.haiku_high.held_out.cost_per_run_usd]] --> with the
   Haiku-written one. (Round 3)
4. **Four of the five misses left with the revised skills were missing speaker notes.** The count covers both skills and both effort levels. The request was for remarks the
   audience should not see. In two of the three runs whose reasoning was readable, Haiku left them out on purpose because it
   feared the audience would see them. The app does show notes over the slide on a computer until the presenter presses N. The fifth miss was a wrong swimlane. (Round 3, `results/runs.jsonl`)
5. **Haiku without a skill took the longest and still failed.** It spent $0.023 <!-- @evidence[[results/scores.json#no_skill.haiku_high.held_out.cost_per_run_usd]] --> and 128 seconds <!-- @evidence[[results/scores.json#no_skill.haiku_high.held_out.seconds_per_run]] --> a run, against 21 seconds <!-- @evidence[[results/scores.json#sonnet_written_downskilled.haiku_high.held_out.seconds_per_run]] -->
   with the revised Sonnet-written skill. (Round 2)
6. **The packaged script also worked on a second, much smaller subject.** With a made-up format for shift cards, one
   round took Haiku from 0/6 <!-- @evidence[[loop-trial/results/scores.json#before_held_out]] --> to 6/6 <!-- @evidence[[loop-trial/results/scores.json#after_held_out]] --> on held-out requests. The skill lacked facts that were in the
   format's manual, so this shows that the script works and says little about harder skills. (Round 5)

## Method

**Tasks.** There are six kinds of request: a spreadsheet model with formulas, a calendar with repeating events, a swimlane
diagram (a process with one lane per role) with a loop, a three-set Venn diagram, a slide deck with an org chart and speaker notes, and a flowchart drawn from
placed shapes. Each kind has a practice version and a held-out version with different names, numbers and wording. The models
that wrote and revised the skills saw only the practice versions.

**Grading.** The grader opens each document with the app's own parsing code and checks everything the request asked for. A
run passes only if nothing is missing or wrong. Known-good answers to all twelve tasks pass. Of 17 answers with one
deliberate change each, 16 fail, and the other turned out to be a valid shorter way to write an overnight event.

**Writing the skills.** Sonnet 5.6 at `low` effort wrote one skill and Haiku 5.5 at `high` wrote another, each from the app's source
and documentation.

**Editing.** Haiku attempted every practice task twice with each skill. Opus 5.6 at `low` effort then got the skill, those 12
attempts, the grader's complaints, the app's source and the `down-skilling` instructions (version 1.9.0), and edited the
skill once.

**Runs.** Each run was a fresh headless Claude Code session with the skill installed and the request as its only prompt. The
session could not see other skills, repositories or earlier transcripts. Each skill was tried three times per held-out task
with Haiku. Sonnet tried the two first-written skills twice per task; the runs without a skill were done once per task. Costs are the ones Claude Code reports.

**Isolation gap.** The app's code was meant to run only in a sandbox without network. Both editing sessions ran some of
it with Node outside that sandbox, because the setup did not prevent it. Their logs show no held-out task or answer. The scripts in
`harness/` block Node, and the editor in the packaged script cannot run commands.

## Log

### Round 1: easy tasks (2026-12-22)

Four simpler tasks were too easy for Sonnet once it had a skill. It passed none without one, and every run with one. These
results are not in `results/`.

### Round 2: harder tasks and Haiku (2026-12-22)

The six tasks above replaced them, and Haiku was added. The first scores for the swimlane task were wrong: the
grader read an arrow's label from an arrow running the opposite way and failed correct diagrams. After the fix the Haiku-written skill
went from 9/18 to 12/18 with Haiku and from 6/12 to 8/12 with Sonnet. All scores here come from the corrected grader.

### Round 3: editing from failed attempts (2026-12-23)

Both skills went through the method once and were tested at `high` and `xhigh` effort.

### Round 4: hand edits (2026-12-23)

I edited the revised Sonnet-written skill by hand and ran it on the held-out tasks: 18 of 18 at `high` <!-- @evidence[[results/scores.json#sonnet_written_downskilled_hand_edited.haiku_high.held_out.passed]] --> and at `xhigh` <!-- @evidence[[results/scores.json#sonnet_written_downskilled_hand_edited.haiku_xhigh.held_out.passed]] -->.
One of the edits answers the missing speaker notes, which I had read about in the held-out failures, so this is not a fair test and is not
among the findings. The text is in `skills/sonnet-written-downskilled-hand-edited/`.

### Round 5: the packaged script (2026-12-23)

The method became `scripts/skill_loop.py` in [`optimizing-skills`](https://github.com/oaustegard/claude-skills/tree/main/optimizing-skills), and was tried on the shift cards in `loop-trial/`: two practice and two held-out
requests, with two tries at each practice request and three at each held-out one. The script's editor gets a one-page prompt with the main steps and not the full `down-skilling` instructions, so
it is not exactly the editor of Round 3. In a first trial the editor's session loaded a plugin from the parent session through an environment
variable. The script now removes that variable and reports any extra plugin. The scores in finding 6 come from a later trial, after that and other
fixes to how the script counts crashed graders and runs stopped at a limit.
