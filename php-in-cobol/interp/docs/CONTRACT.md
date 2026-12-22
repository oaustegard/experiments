# phpcob: a PHP interpreter in GnuCOBOL 3.1

`phpcob file.php` tokenizes, parses to an AST, compiles to bytecode and runs it.
Everything is COBOL. This file is for whoever changes the interpreter, person or
coding agent: how it is laid out, the data it shares and the rules a change
must follow.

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
| `copy/defs.cpy` | level-78 constants: value types `T-*`, token `TK-*`, AST expression nodes `N-*` and statement nodes `S-*`, operators `B-*`/`U-*`, opcodes `OP-*`. Add at the end of a section |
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
| `src/refs.cob` | reference holder counts: how many variables share one reference |
| `src/parse_class.cob` | class, interface, trait and enum statements; fills the class table |
| `src/classtab.cob`, `classlink.cob`, `clsinit.cob` | the class table and lookups; linking (inheritance, interfaces, traits, the fatal errors of a bad declaration); built-in classes |
| `src/namedarg.cob`, `copy/state.cpy` (`g-named`) | named arguments of user functions: `na_find` (parameter by name), `vm_bind_named` (puts the arguments in parameter order at the call). `src/namedpar.cob` holds builtins' parameter names |
| `src/calls.cob` | `new`, method and static calls, visibility of methods, `self`/`parent`/`static`, engine calls into PHP (`vm_callm`) |
| `src/objs.cob` | class statement, instance creation helpers, static properties, class constants, clone, comparison, `__toString` |
| `src/props.cob`, `typecheck.cob` | instance properties: visibility, magic methods, readonly, typed properties |
| `src/native.cob` | built-in methods (exception getters, enum `from`/`cases`, `Closure::bind`, generator methods) |
| `src/gen.cob` | generators: save, resume, `yield from` |
| `src/iter.cob`, `arrayaccess.cob` | `foreach` over Traversable, `instanceof`, Countable, spread; `$obj[...]` |
| `src/builtins/oop.cob` | `get_class_methods`, `is_a`, `iterator_to_array` and the like |
| `src/datetime.cob` | the built-in `DateTime` constructor: string to timestamp |
| `src/streams.cob` | stream resources: whether a resource is an open stream (`stream_open`) and its stream number (`stream_id`; directory handles have none) |
| `src/builtins/*.cob` | PHP functions |
| `src/web.cob`, `copy/web.cpy` | web runs (`phpcob SCRIPT REQUEST-FILE`): the request, superglobals, HTML errors, the response file |
| `src/builtins/header.cob`, `setcookie.cob`, `session.cob` | response headers, cookies, sessions |

## Data

**Value cell**, 16 bytes: `t` BINARY-LONG (type), `h` BINARY-LONG, `i` BINARY-DOUBLE SIGNED.

| type | h | i |
|---|---|---|
| T-NULL, T-TRUE, T-FALSE, T-UNDEF | 0 | 0 |
| T-INT | 0 | the integer |
| T-FLOAT | 0 | IEEE-754 bits (use `fp.cob`; COMP-2 arithmetic is not IEEE exact) |
| T-STRING | offset in `g-heap` (1-based) | length in bytes |
| T-ARRAY | array handle in `g-arr` | 0 |
| T-REF | box number in `g-box` | 0 |
| T-CLOSURE | index in `g-clos` | 0 |
| T-UOBJ | object (exceptions and generators are objects too): index in `g-uo` | 0 |
| T-THUNK | function to run: a class constant or default not yet evaluated (`vm_thunk`) | 0 |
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
a T-REF cell holds the box number. `val_deref` follows it. var_dump prints `&`
only for a box with more than one holder: `rc_holders` counts the T-REF cells that
reach each box from the stack, statics, frames and closures.

**Other tables**, all in `state.cpy`: the value stack `g-stk` (top `g-sp`), call
frames `g-frame` (current `g-fp`), bytecode `g-code(pc)` with `c-op`, `c-a`,
`c-b`, `c-line`, the constant pool `g-const`, closures `g-clos`.

Literal strings passed to `rt_*`, `unsupported` and `out_text` end with a
backslash. The first backslash ends the string, so the text cannot contain one.

**Exceptions**: `CALL "rt_throw" USING "ValueError\" "message\"` throws. After
it `g-halt` is non-zero: just `GOBACK`. `g-halt` is 1 for a fatal stop and 2
while unwinding to a `catch`; any loop that calls user code must stop when it is
not 0. Warnings: `rt_warn`. A missing feature: `unsupported "what\"`.

## Classes and objects

**Class table** `g-uc` (index = class number), members in `g-mm` (methods),
`g-pp` (properties), `g-cc` (constants, enum cases). `ps_class` fills a class's
own member lists. `cls_link` then builds its hash tables (`uc-meth` by lower
case name, `uc-props`, `uc-layout` by object key, `uc-consts`, `uc-sp`
for static properties, `uc-ifaces`) from parent, interfaces, traits and own members, and only then is
the name visible (`uc-decl`). Top-level classes are linked at compile time
(hoisting) when their parents are known; others when `OP-DECLCLASS` runs.
Built-in classes are declared by `cls_init` with the fixed numbers `CLS-*`;
their methods have a negative `mm-fn` (minus the method's `NM-*` number) and run
in `vm_native`.

**Objects** `g-uo(h)`: class, `uo-props` (an ordinary array), `uo-ts` (extra
integer: timestamp, or generator number). Objects are never freed, ids are not
reused, and there is no `__destruct`. Keys in `uo-props` are mangled as PHP's
`(array)` cast shows them (`\0*\0name`, `\0Class\0name`); use `prop_unmangle`.
A value of type T-UNDEF is an uninitialized typed property, or (when the value's h is 1)
one that was `unset`, for which `__get` applies again. All property access goes
through `prop_read`, `prop_write`, `prop_loc` in `props.cob`: a private property
of the calling scope first, then visibility, magic methods (`g-gd` lists
those running, to stop recursion), readonly, type coercion, the dynamic property deprecation.
Exceptions are ordinary objects; `exc_get`/`exc_put` read their properties.

**Calls.** `OP-INITM`/`INITS`/`NEW` push a pending call in `g-call` with
`cl-this`, `cl-scope`, `cl-static` and, for `__call`, the forwarded name
(its length is `cl-mgl`, -1 when not forwarding). `cl-kind`: 1 user function, 2 builtin, 3 discard (class with
no constructor), 4 native method. A frame has `fr-this`, `fr-class` (scope for
visibility and `self`), `fr-static` (late static binding) and `fr-gen`.
`$this` is an ordinary local named `this`, at slot `fn-this(f)`.
`fr-flags` holds one of these values: 1 entered from a builtin callback, 2 eval,
4 generator, 5 entered by `vm_callm`. A class operand in bytecode is a constant index of the name, or
`CO-SELF`/`CO-PARENT`/`CO-STATIC`/`CO-STACK`, or `<= -1000` for class number
`-1000 - a` (`cls_operand` decodes).

**Calling PHP from COBOL**: `vm_callm(obj mm argc args flags result)` for a
method (`mm` is its index in `g-mm`; pass flags 5), `vm_call` for a callable value. Every program on the stack
when PHP code runs must be `IS RECURSIVE` with its state in `LOCAL-STORAGE`,
or cobc aborts with "recursive CALL". Copy `LINKAGE` arguments that point at a
caller's `WORKING-STORAGE` before calling, and pass such items `BY CONTENT`.
Check `g-halt` after every call.

## Generators

A function containing `yield` has `fn-gen = 1` and starts (after its parameter
defaults) with `OP-GENSTART`: the frame is saved and a `Generator` object is
returned without running the body. The object's `uo-ts` is an index into `g-gn`.

A suspended generator owns a block in `g-gpool` (`gen_save`/`gen_load`) holding:
the stack slice `g-stk(fr-base .. g-sp)` (locals and evaluation temporaries,
including foreach iterators), its pending calls (`g-call` with `cl-fp` = its
frame, `cl-base` stored relative) and its try handlers (`g-hnd`, `hn-sp`
relative). `g-gn` holds function, pc, argc, closure, `$this`, scope, static,
current key and value, auto key, state (`GS-*`) and return value. Anything new
that is per frame and lives outside the stack slice must be added to
save and load.

`gen_resume` pushes a frame on top of the stack, loads the block rebased, and
runs `vm_run` recursively; `OP-YIELD` (`gen_yield`) saves and leaves that
`vm_run`, a `return` finishes the generator. The sent value is pushed as the
result of the `yield` expression; `throw()` raises at the yield.
`yield from` is `OP-YFSTART` (delegate and a slot for the sent value) then
`OP-YFROM`, which yields one element and stays on the same instruction until
the delegate is exhausted. A thrown exception is passed down to the delegate as
a `T-THUNK` value in the sent slot. An exception that escapes a generator
finishes it and propagates to the resumer. There is a limit of 30000 generator
objects per run.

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

- GnuCOBOL 3.1.2's `CBL_` file routines (`CBL_CREATE_DIR`, `CBL_CHANGE_DIR`,
  `CBL_DELETE_FILE`, ...) turn a one-character name into an empty one:
  `CALL "path_sys"` on the path first (`path_stat.cob`).

## Not implemented

`__destruct`; trait adaptations (`insteadof`, `as`); compile-time checks of
overriding signatures and magic method signatures; parameter checks against a class
type unless it is a plain class name (not `?T`, a union or an intersection);
return type checks against classes; autoloading; namespaces; `Fiber`, `WeakMap`,
`ArrayIterator`, Reflection; attributes (`#[...]` is skipped); `include`/`require`, `goto`,
named arguments to a builtin not in `src/namedpar.cob`, to `__call` and native methods, or by reference through a method or constructor (`src/namedarg.cob` binds them for user functions); `sprintf` padding beyond the common cases; most of the
standard library. `DateTime` only from a string in a UTC, GMT or numeric-offset
zone, since there is no zone database.

## Rules

- A fix must be general. Never branch on a test's name or on values copied from
  a test, and never print a test's expected output directly. The grader refuses
  to build sources whose code (comments aside) names `.phpt`, a php binary or
  `CALL "SYSTEM"`.
- Keep edits small and inside `src/` and `copy/` (notes may go in this file).
  A change under `tests/` or to `build.py` gets your whole diff rejected.
