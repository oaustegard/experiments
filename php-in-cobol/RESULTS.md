# php-in-cobol: can Haiku 5.5 write a PHP interpreter in COBOL?

A tongue-in-cheek follow-up to `haiku-cc`: one bad language implemented in another, graded by
php-src's own tests. This pilot asks the question that decides whether a full swarm is worth running:
can Haiku 5.5 write working COBOL at all?

## Answer

Yes. Three independent Haiku 5.5 agents, each starting from a COBOL stub that prints nothing, wrote
real tree-walking PHP interpreters in GnuCOBOL 3.1 of 946 to 1,464 lines.
The best passed 7 <!-- @evidence[[results/summary.json#best_visible]] --> of 20 visible tests
and 3 <!-- @evidence[[results/summary.json#best_heldout]] --> of 10 hidden ones, and none hard-coded an answer. The run cost
$1.44 <!-- @evidence[[results/summary.json#total_cost_usd]] --> in about 20 minutes of wall clock.
Every agent stopped before arrays: COBOL has no hash maps or heap, and each one wrote that arrays
would need a heap built from `OCCURS` tables. That heap is the piece a full run would have to design
up front, the way the Opus foundation set the IR for `haiku-cc`. A run where workers keep failing
on arrays after the foundation exists would change this answer.

## Findings

1. Haiku writes working COBOL from nothing: 3 of 3 agents built interpreters that pass visible and
   hidden tests; the best reached 7/20 visible <!-- @evidence[[results/summary.json#agents.a3.visible_passed]] -->
   for $0.37 <!-- @evidence[[results/summary.json#agents.a3.cost_usd]] --> (a3, pilot).
2. All three hit the same GnuCOBOL 3.1 walls and found the same ways round them: nested programs
   cannot have LOCAL-STORAGE, so recursion lives in top-level `RECURSIVE` programs; shared state goes
   in `EXTERNAL` items, which start as garbage and segfault until moved to explicitly (agent notes,
   `pilot/a*/result.json`, pilot).
3. All three skipped a parse tree. They execute straight from the token stream, parsing skipped
   branches with a "no side effects" flag and re-seeking to a loop's condition. It worked for `if`
   and `while`; a1's loops still timed out (`pilot/a*/src`, pilot).
4. Hidden tests trail visible ones (best 3/10 against 7/20), with no sign of overfitting: the source
   contains none of the expected outputs, and the hidden passes are the same features (echo, if,
   loops, comments) (pilot table).
5. Cost per agent was $0.37 to $0.55 for 10 to 20 minutes; none reached its $0.65 cap (`pilot/run/ledger.jsonl`).

## Method

- Tests: php-src `tests/lang` cases with only `--FILE--` and `--EXPECT--` sections, at most 30
  lines, no classes, generators, includes or `eval`, and passing under local PHP 8.3 (57 eligible).
  20 visible, spread from 1 to 14 lines; 10 hidden, picked from the rest (`select_tests.py`). The
  test files are copied from php-src (PHP License 3.01).
- Grader `seed/run.py`: builds `src/*.cob` with `cobc -x -free`, runs each program with an empty
  `PATH`, compares trimmed stdout with EXPECT as `run-tests.php` does, and refuses sources that name
  `SYSTEM` or a php binary.
- Arms: 3 independent Haiku 5.5 headless children (`dispatching-subagents` `headless_fanout.py`),
  each in its own copy of `seed/`, prompt in `pilot/tasks.jsonl`, $0.65 budget each, $2 overall.
- Checks: held-out pass rate, a grep of each source for expected-output strings, the agents' own notes.

## Log

### 2026-12-21: web page

The interpreter now runs in the browser at
[experiments.austegard.com/php-in-cobol/web/](https://experiments.austegard.com/php-in-cobol/web/):
cobc's C output and GnuCOBOL's runtime compiled with Emscripten 3.1.6 (`wasm/`), page in `web/`.
Two porting bugs appeared only under WebAssembly. Cross-compiling, GnuCOBOL's `configure` writes an
unexpanded `$COB_LI_IS_LL` into `config.h`, which truncated 64-bit numbers. cobc's C also sets one
temporary field descriptor in two arguments of the same call, which GCC evaluates in a safe order and
clang does not, so `strtr` silently did nothing. `wasm/build_deps.sh` and `wasm/build_wasm.py` fix
both.

### 2026-12-21: pilot

Two launches failed before the real run, for about $0.01 combined. In the first, `cd` was not on the
Bash allowlist and every agent quit after one denied command. In the second, every Bash command was
denied, even `ls` with `Bash(ls:*)` allowed: the runner's default working directory is its `--work`
directory, and `dontAsk` refuses commands on paths outside the working directory. Setting `--cwd` to
the directory holding all three agent folders fixed it, confirmed by a $0.001 probe agent.

| agent | COBOL lines | visible /20 | hidden /10 | cost | seconds | turns |
|---|---|---|---|---|---|---|
| a1 | 1,389 | 3 | 3 | $0.554 | 784 | 64 |
| a2 | 946 | 3 | 1 | $0.516 | 1,169 | 120 |
| a3 | 1,464 | 7 | 3 | $0.370 | 626 | 46 |

a3 passed echo, if/elseif/else (including the `if: endif;` form), while, for, functions, recursion,
static variables, interpolation and `func_num_args`. None did arrays, floats, references or
`preg_match`.

Prior art (two searches): no PHP interpreter in COBOL found; a Common Lisp interpreter in COBOL
exists (github.com/zidonb/Cobol). Factory.ai's Legacy-Bench (April 2026) reports agent COBOL ability
near zero on bug fixing; this pilot's task, writing new COBOL against tests that run, is a different
and easier one.
