# php-in-cobol: plan for the full run

What this is: a PHP interpreter written in COBOL (GnuCOBOL), built by a swarm of cheap agents and
graded by php-src's own tests. A pilot on 2026-12-21 showed Haiku 5.5 can write working COBOL: three
agents starting from a stub reached 3, 3 and 7 of 20 visible tests for $1.44 in total, and all three
stopped at arrays (`RESULTS.md`). This file is the task list for the next session. Work the tasks in
order, tick each box when its check passes, and update `RESULTS.md` (Answer, Findings, Log) at every
stop point.

## Read first

1. This experiment's `RESULTS.md`, then the repo's `CLAUDE.md` (finishing rules, RESULTS shape) and
   `METHODS.md` (grep `headless`, `swarm`, `haiku-cc`).
2. `haiku-cc/RESULTS.md`: the same pattern (an expensive model writes the foundation, Haiku workers
   fix clustered failures behind a no-regression gate) and its failures: stale known-failing state
   after a merge that fixes a whole cluster, a sampled gate letting regressions through, and slow
   serial final measurements.
3. The `swarming-to-green` skill (`/mnt/skills/user/swarming-to-green/SKILL.md`), which packages that
   harness, and `dispatching-subagents` for `headless_fanout.py`.

## Rules that hold throughout

- **Budget.** Stage 0 is quoted at $40 and needs Oskar's go-ahead before it starts (claude-workspace
  `config_get('llm-spend-gate')`). Each later stage needs its own go-ahead, with a quote repriced from
  stage 0's measured cost per worker. Kill a stage that runs 25% over its quote. Report cost from the
  ledgers.
- **php-src test files are third-party code.** Run them only inside claude-workspace
  `scripts/jail.sh`: the grader and `tools/eligible.py` included. The pilot broke this rule
  (`select_tests.py` ran tests/lang through local PHP outside the jail); do not repeat it.
- **Headless children need `--cwd` set to a directory that contains all their files**, plus
  `Bash(cd:*)`. Otherwise `dontAsk` denies every Bash command and Haiku quits (METHODS.md). Test the
  allowlist with a $0.001 probe child before each launch.
- **Everything the interpreter does is COBOL.** The grader refuses `SYSTEM` calls and any php binary.
- **Grade generality.** Keep a held-out set the workers never see. Read new code for branches on
  test names or embedded expected output.
- **Commit and push to `main`** at every stop point (author `Oskar Austegard <oskar@austegard.com>`).

## Tasks

### Stage 0: foundation and `tests/lang` (quote $40, go-ahead needed)

- [x] **1. Count the usable tests, inside the jail.** Sparse-clone php-src at a pinned commit into
  `/tmp/jail/php-src` (`Zend/tests`, `tests/lang`, `ext/standard/tests`), chown it to `nobody`, and run
  `tools/eligible.py` through `scripts/jail.sh` for `tests/lang`, `Zend/tests` and
  `ext/standard/tests/{strings,array,math,general_functions}`. Record the commit and counts in
  `results/eligible.json`. Check: the counts are in RESULTS.md, and the jail logged the run. Raw file
  counts are 291, 5,783 and 2,136; the quote assumed 4,500 to 5,500 usable in total.
- [x] **2. Extend the grader for EXPECTF.** `seed/run.py` compares EXPECT only. Add EXPECTF matching
  (the regex translation in `tools/eligible.py`), and have the grader run each test through the jail.
  Check: the stub still scores 0 and a hand-written passing case scores 1.
- [x] **3. Write the foundation (the session model, not Haiku).** Design before code. Write
  `CONTRACT.md` covering the value representation (a tagged value in a heap built from `OCCURS`
  tables), refcounting or arena freeing, variable-length strings, PHP's ordered hash-map arrays,
  symbol tables, call frames, and how recursion works within GnuCOBOL 3.1's limits (no LOCAL-STORAGE
  in nested programs; uninitialised `EXTERNAL` items). Then implement a tokenizer, a parser to an AST
  held in tables, and an evaluator that covers enough to pass about a third of `tests/lang`. Reuse
  what the pilot agents learned (`pilot/a*/result.json`, `pilot/a3/src/main.cob`). Check: the
  foundation passes its share of `tests/lang`, and `CONTRACT.md` documents every table a worker will
  touch.
- [x] **4. Set up the swarm harness.** Cluster the failing tests by a normalised failure signature,
  give each worker one cluster in its own worktree, and merge serially behind a gate that reruns
  every previously passing test plus the whole cluster: no sampling, after haiku-cc. Check: a dry run
  with 2 workers merges at least one fix and rejects one planted regression.
- [x] **5. Swarm on `tests/lang`.** Use Haiku 5.5 workers, `headless_fanout.py`, a per-worker cap of
  about $0.15, and about 150 workers. Log the cost per worker and per test fixed. Check: the pass rate
  on visible and held-out tests is in RESULTS.md.
- [x] **Stop point.** Continue only if more than 70% of usable `tests/lang` pass and the mean cost is
  at most $0.12 per worker. Otherwise write up and stop. Reprice stages 1 and 2 from the measured
  numbers and ask Oskar.

### Stage 1: the non-OOP language and the standard library (quoted $60 to $150, go-ahead needed)

- [x] **6.** Add the non-OOP part of `Zend/tests` and `ext/standard/tests/{strings,array,math,general_functions}`
  to the suite. Built-ins are mostly mechanical work for workers; warnings and notices must match
  PHP's text, including `in %s on line %d`.
- [x] **7.** Swarm in rounds of about 200 workers, refreshing every known-failing test in a cluster
  after any merge into it. Stop when the pass rate per dollar is flat for two rounds.

### Stage 2: classes, exceptions, closures and generators (quoted $50 to $200, go-ahead needed)

- [x] **8.** Before any swarm, decide (in the foundation model's session) how generators suspend in a
  tree-walking COBOL interpreter: an explicit evaluation stack, or a rewrite to a state machine. If it
  needs a redesign of the core, stop and report.
- [x] **9.** Swarm on the rest of `Zend/tests`, escalating the leftover clusters to a stronger model
  in isolation, as haiku-cc did with Sonnet.

### Finish

- [x] **10.** Run one final measurement of every suite at the final commit (fan it out to sibling
  sessions, haiku-cc lesson 2), and complete RESULTS.md, the README index row and METHODS entries
  according to the repo's CLAUDE.md.

## Files

| path | what |
|---|---|
| `seed/` | stub `src/main.cob`, grader `run.py`, 20 visible tests |
| `heldout/` | 10 tests the pilot agents never saw |
| `pilot/` | the three pilot interpreters, their notes and the run ledger |
| `select_tests.py` | picks the pilot tests (ran unjailed; see Rules) |
| `tools/eligible.py` | counts usable tests; jail only |
| `results/summary.json` | pilot numbers that RESULTS.md cites |
