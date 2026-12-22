# php-in-cobol: a PHP interpreter in COBOL, built by coding agents

A tongue-in-cheek answer to OpenAI's jillclimb, a JavaScript engine in Rust: PHP interpreted in
COBOL, two unfashionable languages, with a small model doing much of the work. The result runs as a one-file PHP website in a browser tab
([live page](https://experiments.austegard.com/php-in-cobol/web/)).

## Answer

It works, partly. The interpreter passes 2,739 <!-- @evidence[[results/measure-3aea108.json#visible_passed]] --> of 4,007 tests from PHP's own suite that
the agents could see and 589 <!-- @evidence[[results/measure-3aea108.json#heldout_passed]] --> of 975 held back from them (68% against 60%). Haiku 5.5
workers wrote 49% <!-- @evidence[[results/attribution.json#pct_swarm]] --> of its 72,000 lines of COBOL as 373 <!-- @evidence[[results/costs.json#merged]] --> merged
fixes for $20.99 <!-- @evidence[[results/costs.json#swarm_usd]] -->. A larger model wrote the starting interpreter and the class,
web and regular-expression subsystems, at a cost that was not metered. Compiled to WebAssembly it
answers six example web applications the way PHP 8.3 does. It is far from complete: no database,
network, namespaces or `include`, and float arithmetic is slow. The gap suggests the visible score overstates
coverage; a test on PHP programs from outside php-src would check that.

## Findings

1. Visible scores overstate coverage where the swarm fixed one test group at a time: strings pass 404
   of 421 visible and 76 of 98 held out, arrays 552 of 569 and 120 of 142 <!-- @evidence[[results/measure-3aea108.json#heldout]] -->.
2. The last swarm run's gain on class and generator tests partly carried over to held-out tests: 41% to 54% visible, 41% to 49%
   held out (862 to 1,128 of 2,104; 211 to 253 of 513) <!-- @evidence[[results/measure-3aea108.json#visible]] -->.
   (`results/measure-a5fe8e7.json` before, `results/measure-3aea108.json` after).
3. Haiku wrote 49% of the lines, the larger model's foundation 19% and its four feature agents
   32% <!-- @evidence[[results/attribution.json#pct_feature_agents]] -->.
4. No test names, expected-output lines or input strings from the tests appear in the COBOL, searched
   at commit a5fe8e7.
5. A WebAssembly build can fail where the native one passes. Three such faults appeared (argument
   evaluation order, a `config.h` variable, missing call arguments); see `wasm/build_wasm.py`, `wasm/build_deps.sh` and METHODS.

## Method

The interpreter is GnuCOBOL 3.1.2: tokenizer, parser, compiler to bytecode, virtual machine
(`interp/`). php-src `.phpt` tests from `tests/lang`, `Zend/tests` and the string, array, math and
general-function folders grade it, run only inside a sandbox without network. A fifth of each suite, picked by a hash of
the file name, is held out. A larger model wrote the foundation; Haiku 5.5 workers each took one group
of failing tests in a worktree (`swarming-to-green`), and a fix merged only if no passing test broke.
`wasm/check_web.py` compares the six web examples with PHP's built-in server (`php -S`).

The pilot that preceded this asked whether Haiku can write COBOL at all: three agents from an empty
stub each wrote an interpreter, the best passing 7 <!-- @evidence[[results/summary.json#best_visible]] --> of 20 visible and 3 of 10 hidden tests for
$1.44 <!-- @evidence[[results/summary.json#total_cost_usd]] --> together, and none reached arrays (`pilot/`).

## Log

### 2026-12-22: stage 2, classes and generators, and the final measurement

One agent on a larger model designed and wrote classes and generators (the VM already kept an explicit
stack, so a generator saves and restores its frame). The Haiku swarm then ran on every suite for 99
of its 110 minutes and merged 96 fixes for $3.56; a container restart stopped it. Class and generator
tests went from 862 to 1,128 of 2,104 visible and from 211 to 253 of 513 held out. Rebuilding the
page then showed `preg_match` with `\p{..}` crashing under WebAssembly: five calls passed three of a
routine's four arguments, which a native build tolerates.

### 2026-12-22: the page serves web pages

The page now treats the script as `index.php` of a one-file site. The response is rendered in a
sandboxed frame, its links and forms send GET and POST requests back to the script, and cookies,
sessions and written files carry over until Reset. Four agents added classes and generators, the web
request runtime (superglobals, headers, cookies, sessions), a backtracking regular-expression engine
and the missing date, file, JSON and string functions. `wasm/check_web.py` sends the six example
scripts the same requests on PHP 8.3's built-in server and on the WebAssembly build, and compares
every status code and page, with timestamps normalised.

At commit a5fe8e7 of the interpreter it passes 2,402 <!-- @evidence[[results/measure-a5fe8e7.json#visible_passed]] --> of 4,007 visible
tests and 535 <!-- @evidence[[results/measure-a5fe8e7.json#heldout_passed]] --> of 975 held-out ones, now counting the class and generator
folders of `Zend/tests` (862 of 2,104 visible).

Float arithmetic is slow, because `fp.cob` does it on GnuCOBOL's decimal type: a Mandelbrot page of
about 1,800 points took 1.6 s natively and 7.5 s in WebAssembly, so it is not among the examples.

File functions brought out two more faults. GnuCOBOL 3.1.2's `CBL_` routines turn a one-character
path into an empty one, in native builds too, and emscripten's file system resolves `file/.`, which
the interpreter's directory test relied on.

### 2026-12-22: stage 1, the non-OOP language and the standard library

The suite grew to the `Zend/tests` cases that use no classes and the `ext/standard/tests` folders for
strings, arrays, math and general functions. A Haiku 5.5 swarm (`swarming-to-green`) ran in two
launches; the first crashed when a test's diff held NUL bytes, and the second used a patched copy of
the skill. 453 workers merged 251 fixes for $11.89 of worker spend, against a quote of $60 to $150.
Merges fell from 102 in the first 20 minutes to 10 in the last 40.

| suite (visible tests) | after stage 0 | after stage 1 |
|---|---|---|
| `tests/lang` | 118/169 | 137/169 |
| `Zend/tests`, no classes | 247/607 | 361/607 |
| strings | 42/421 | 398/421 |
| array | 84/569 | 521/569 |
| math | 7/25 | 14/25 |
| general functions | 9/112 | 44/112 |

A swarm worker found a grader bug: `.phpt` files were read in text mode, which turns a lone CR into
LF, so some correct output could not match. Later measurements use the fixed grader.
The counts above are a rerun at the stage's last commit (1,475 of 1,903). One `crypt` test and one
`range` test run close to the 10 s limit and can time out on a loaded machine.

### 2026-12-21: stage 0, foundation and `tests/lang`

The session model wrote the foundation (tokenizer, parser, compiler to bytecode, a VM with an explicit
stack, builtins, `interp/docs/CONTRACT.md`), which passed 68/169 visible `tests/lang` cases. 50 Haiku
5.5 workers merged 25 fixes: 118/169 visible and 22/38 held out, for $5.78 of worker spend against a
$40 quote ($0.12 a worker). The plan's stop rule asked for more than 70% of `tests/lang`; 118/169 is
69.8%. The run continued because its instruction was to stop only if costs or results spiralled.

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


### 2026-12-21: pilot method and findings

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
