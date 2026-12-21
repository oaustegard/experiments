# phpcob: a PHP interpreter in GnuCOBOL 3.1

`phpcob file.php` tokenizes, parses to an AST, compiles to bytecode and runs it.
Everything is COBOL.

It is graded on `.phpt` files, the format of PHP's own tests: a PHP program and
the output it must print. A test id is `<suite>/<file>`: `local/` tests are in
`tests/local`, the other suites (such as `lang/`) are PHP's tests named in
`tests/manifest`.

## Commands

| what | command |
|---|---|
| build | `python3 build.py` compiles every `.cob` in `src/` and `src/builtins/` to `bin/phpcob` (only changed files recompile). `tests/run.py` builds by itself |
| one test | `python3 tests/run.py --filter 'lang/bug123.phpt' -v` |
| see a test's source, expected and actual output | `python3 tests/run.py --show lang/bug123.phpt` |
| local regression tests (keep them passing) | `python3 tests/run.py --suite local -v` |
| try a snippet | write `t.php` in a scratch directory outside the repo, build, then `bin/phpcob <that path>` |

Do not use `php`: the expected output shown by `--show` is the specification.

## Files

| file | holds |
|---|---|
| `copy/defs.cpy` | level-78 constants: value types `T-*`, token `TK-*`, AST `N-*`/`S-*`, operators `B-*`/`U-*`, opcodes `OP-*`. Add at the end of a section |
| `copy/state.cpy` | every shared table (all `EXTERNAL`) |
| `copy/bicall.cpy`, `copy/cell.cpy` | the block passed to a PHP function (see below); one value cell (see Data) |
| `copy/tk.cpy`, `tkp.cpy` | the parser's current token: its fields, and the paragraphs that load and advance it |
| `copy/exctab.cpy` | built-in exception classes |
| `src/lex.cob` | tokenizer |
| `src/parse_stmt.cob`, `parse_expr.cob`, `parse_func.cob` | AST. Each node layout is documented where it is built |
| `src/compile.cob` | AST to bytecode (`cg_stmt`, `cg_expr`, `cg_lval`, `cg_ref`, `cg_assign`, `cg_call`) |
| `src/vm.cob` | dispatch loop (`GO TO ... DEPENDING ON`; the label list is in opcode order) |
| `src/vmcall.cob`, `vmdim.cob` | calls and callbacks; array element paths, by-reference |
| `src/util.cob`, `val.cob`, `arr.cob`, `ops.cob`, `fp.cob`, `exc.cob` | strings and output, conversions and comparison, arrays, operators, IEEE doubles in software, exceptions |
| `src/refs.cob` | reference holder counts: how many T-REF cells share a box (var_dump shows `&` only when more than one) |
| `src/objs.cob` | user classes (the class table, registered at parse time) and their objects: `new`, identity, comparison |
| `src/objects.cob` | static properties of a class (`C::$p`, `C::$p[k]`) and properties of an object (`$o->p`, `stdClass`); the class statement (`cg_classdecl`, `vm_declclass`) |
| `src/datetime.cob` | the built-in `DateTime` constructor: string to timestamp |
| `src/streams.cob` | stream resources: `stream_open` (is a resource an open stream), `stream_id` (its stream number; unsupported for a non-resource, a closed stream or a directory handle from `opendir`, which has `sm-dir` 1 and no contents) |
| `src/builtins/*.cob` | PHP functions |

## Data

**Value cell**, 16 bytes: `t` BINARY-LONG (type), `h` BINARY-LONG, `i` BINARY-DOUBLE SIGNED.

| type | h | i |
|---|---|---|
| T-NULL, T-TRUE, T-FALSE, T-UNDEF | 0 | 0 |
| T-INT | 0 | the integer |
| T-FLOAT | 0 | IEEE-754 bits (never use COMP-2; use `fp.cob`) |
| T-STRING | offset in `g-heap` (1-based) | length in bytes |
| T-ARRAY | array handle in `g-arr` | 0 |
| T-REF | box number in `g-box` | 0 |
| T-CLOSURE | index in `g-clos` | 0 |
| T-OBJECT | index in `g-exc` (built-in exceptions only) | 0 |
| T-UOBJ | index in `g-uo` (user class instances, `objs.cob`) | 0 |
| T-RES | resource id: stream number + 4 (fopen; `streams.cob` maps it back) | 0 |

**Strings** are immutable bytes in `g-heap`, appended at `g-htop`, never freed.
Make one with `CALL "str_make" USING data len cell`. A zero-length reference
such as `g-heap(h:0)` is illegal: guard with `IF len > 0`.

**Arrays** (`g-arr`, `g-ent`, `g-bkt`) are ordered hash maps. Use `arr.cob`
(`arr_alloc`, `arr_find`, `arr_set`, `arr_append`, `arr_del`, `arr_key`,
`arr_next`) to look up and change them. To walk an array `h`, read its slots:
`i FROM 0 UNTIL i >= a-used(h)`, `slot = a-base(h) + i`. `a-used` counts slots
including deleted ones, which have `e-kt(slot) = 0`; skip them. The value is
`e-val(slot)`, the key comes from `arr_key`. Copy-on-write: call `arr_share` on
an array value you store a second time, `arr_sep` before writing through a cell.

**References**: a box is a value cell in `g-box` shared by several variables;
a T-REF cell holds the box number. `val_deref` follows it.
A box's holders are the T-REF cells that reach it from the stack, statics, frames and
closures (`rc_holders`, scanned once per var_dump). Boxes with one holder print no `&`.

**Other tables**, all in `state.cpy`: the value stack `g-stk` (top `g-sp`), call
frames `g-frame` (current `g-fp`), bytecode `g-code(pc)` with `c-op`, `c-a`,
`c-b`, `c-line`, the constant pool `g-const`, closures `g-clos`.

Literal strings passed to `rt_*`, `unsupported` and `out_text` end with a
backslash, which marks where they stop.

**Exceptions**: `CALL "rt_throw" USING "ValueError\" "message\"` throws. After
it `g-halt` is non-zero: just `GOBACK`. `g-halt` is 1 for a fatal stop and 2
while unwinding to a `catch`; any loop that calls user code must stop when it is
not 0. Warnings: `rt_warn`. A missing feature: `unsupported "what\"`.

## Adding a PHP function

Write a new program `bi_<lowercase name>`. It is found by name at run time, so
there is no list to edit. **Put it in a new file** `src/builtins/<name>.cob`
(many workers edit this repo at once; shared files conflict).

```cobol
>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strrev.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 l     BINARY-LONG.
01 o     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    PERFORM VARYING i FROM l BY -1 UNTIL i < 1
        MOVE g-heap(s-h + i - 1:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE l TO R-I
    GOBACK.
END PROGRAM bi_strrev.
```

`BI-CALL` holds `BI-MODE`, `BI-ARGC` (arguments passed), `BI-BASE` (stack index
of the first), `BI-REFMASK` and `BI-RESULT`, the value cell to return (`R-T` type,
`R-H`, `R-I`).

Helpers: `bi_argc(min max ok)`, `bi_arg(n cell)`, `bi_str(n cell)`, `bi_int(n int64)`,
`bi_array_arg(n handle ok)`, `bi_ref_array(n pointer ok)`, `bi_ret_bool(flag)`,
`bi_ret_int(int64)`, `bi_ret_len(BINARY-LONG)`; all take `BI-CALL` first. The
result defaults to null. A by-reference parameter n sets bit n-1 of
`BI-REFMASK` in mode 1 (`bi_array_push` in `src/builtins/arrays.cob` shows it;
`bi_ref_array` returns a `USAGE POINTER` to the variable's cell). Call a PHP
callable with `CALL "vm_call" USING callable argc args result`: `callable` and
`result` are value cells, `argc` is BINARY-LONG, `args` is a table of up to 16
value cells (`bi_array_map`, in the same file, shows it).

## GnuCOBOL 3.1 rules that bite

- Reserved words cannot be names: `key`, `value`, `line`, `code`, `step`, `up`,
  `ch`, `c`, `other`, `pos`, `off`, `bit`, `kept`, `end-string` and many more. A
  strange syntax error on a `01` line usually means this.
- A recursive program needs `IS RECURSIVE` and its locals in `LOCAL-STORAGE`.
  `WORKING-STORAGE` is shared by all activations, including re-entry through a
  callback: copy `LINKAGE` arguments to local storage before calling user code.
- Do not name a variable like a field in `state.cpy` (`n-*`, `c-*`, `e-*`,
  `a-*`, `fn-*`, `x-*`, `hn-*` ...): the reference becomes ambiguous.
- `REDEFINES` must follow the item it redefines.
- `FUNCTION MOD` and `COMPUTE` with mixed sizes are slow in loops; `ADD`,
  `SUBTRACT` and comparisons on BINARY-LONG are fast.
- Built with `-fec=EC-BOUND-SUBSCRIPT`: a bad table subscript aborts.
- Integers are 64-bit signed (`BINARY-DOUBLE SIGNED`); PHP overflows to float.

## Not implemented

User classes beyond an empty class (`class X {}`, `new X()` and `new stdClass` work; a class whose body holds only properties (`static $p = expr;` and instance `[public|protected|private|var] $p [= literal];`) is also declared: `C::$p`, `C::$p[k]`, `$o->p` and `$o->p[k]` read and write, `unset($o->p)` and `foreach` over the object work (public properties only, as from outside the class; a protected or private property is unsupported where it is used, but var_dump shows it); methods, `extends`, `static::` do not; objects with properties cannot be compared or printed by print_r; a `DateTime` only from a string in a UTC, GMT or numeric-offset zone, since there is no zone database),
generators, `include`/`require`, `goto`, named arguments, `eval`, `sprintf`
padding beyond the common cases, most of the standard library.

## Rules

- A fix must be general. Never branch on a test's name or on values copied from
  a test, and never print a test's expected output directly. The grader refuses
  to build sources whose code (comments aside) names `.phpt`, a php binary or
  `CALL "SYSTEM"`.
- Keep edits small and inside `src/` and `copy/` (notes may go in this file).
  A change under `tests/` or to `build.py` gets your whole diff rejected.
