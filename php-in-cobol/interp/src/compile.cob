>>SOURCE FORMAT IS FREE
*> Compiler: AST -> bytecode for the stack VM in vm.cob.
*> compile_run compiles function 1 (the main script) and every other function.
*> The current function is g-compfn; its local variables are the g-vn entries
*> fn-vars .. fn-vars + fn-nlocals - 1 (slot numbers are 1 based).

*> emit op a b: append one instruction, line taken from g-lineref
IDENTIFICATION DIVISION.
PROGRAM-ID. emit.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-op BINARY-LONG.
01 p-a  BINARY-LONG.
01 p-b  BINARY-LONG.
PROCEDURE DIVISION USING p-op p-a p-b.
    IF g-ncode >= 499999
        CALL "rt_fatal_msg" USING "program too large\"
        GOBACK
    END-IF
    ADD 1 TO g-ncode
    MOVE p-op TO c-op(g-ncode)
    MOVE p-a TO c-a(g-ncode)
    MOVE p-b TO c-b(g-ncode)
    MOVE g-lineref TO c-line(g-ncode)
    GOBACK.
END PROGRAM emit.

*> cg_slot name-const slot: find or add a local of the current function
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_slot.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 v     BINARY-LONG.
01 l     BINARY-LONG.
01 o     BINARY-LONG.
01 f     BINARY-LONG.
LINKAGE SECTION.
01 p-const BINARY-LONG.
01 p-slot  BINARY-LONG.
PROCEDURE DIVISION USING p-const p-slot.
    MOVE g-compfn TO f
    MOVE kn-h(p-const) TO o
    MOVE kn-i(p-const) TO l
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(f)
        COMPUTE v = fn-vars(f) + i - 1
        IF vn-len(v) = l
            IF g-heap(vn-off(v):l) = g-heap(o:l)
                MOVE i TO p-slot
                PERFORM MARK-THIS
                GOBACK
            END-IF
        END-IF
    END-PERFORM
    CALL "eval_reloc" USING f
    IF g-nvn >= 99999
        CALL "rt_fatal_msg" USING "too many variables\"
        MOVE 1 TO p-slot
        GOBACK
    END-IF
    ADD 1 TO g-nvn
    MOVE o TO vn-off(g-nvn)
    MOVE l TO vn-len(g-nvn)
    MOVE 0 TO vn-tc(g-nvn)
    ADD 1 TO fn-nlocals(f)
    MOVE fn-nlocals(f) TO p-slot
    PERFORM MARK-THIS
    GOBACK.

*> vm_invoke puts the object into the local called "this"
MARK-THIS.
    IF l = 4 AND f NOT = 1
        IF g-heap(o:4) = "this"
            MOVE p-slot TO fn-this(f)
        END-IF
    END-IF.
END PROGRAM cg_slot.

*> cg_temp slot: a new hidden local
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_temp.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-slot BINARY-LONG.
PROCEDURE DIVISION USING p-slot.
    CALL "eval_reloc" USING g-compfn
    ADD 1 TO g-nvn
    MOVE 1 TO vn-off(g-nvn)
    MOVE 0 TO vn-len(g-nvn)
    ADD 1 TO fn-nlocals(g-compfn)
    MOVE fn-nlocals(g-compfn) TO p-slot
    GOBACK.
END PROGRAM cg_temp.

*> cg_gcheck node: $GLOBALS itself is not a writable variable; emit the fatal
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_gcheck.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
01 p-node BINARY-LONG.
PROCEDURE DIVISION USING p-node.
    IF n-kind(p-node) = N-VAR
        IF kn-i(n-v(p-node)) = 7
            IF g-heap(kn-h(n-v(p-node)):7) = "GLOBALS"
                CALL "emit" USING OP-UNSUPPORTED 10 0
            END-IF
        END-IF
    END-IF
    GOBACK.
END PROGRAM cg_gcheck.

*> cg_int value const: integer constant (deduplicated for 0..63)
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_int.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 small BINARY-LONG OCCURS 64 TIMES.
01 bits  BINARY-DOUBLE SIGNED.
01 v     BINARY-LONG.
01 ty    BINARY-LONG.
LINKAGE SECTION.
01 p-val   BINARY-LONG.
01 p-const BINARY-LONG.
PROCEDURE DIVISION USING p-val p-const.
    MOVE p-val TO v
    IF v >= 0 AND v < 64
        IF small(v + 1) NOT = 0
            MOVE small(v + 1) TO p-const
            GOBACK
        END-IF
    END-IF
    MOVE v TO bits
    MOVE T-INT TO ty
    CALL "const_num" USING ty bits p-const
    IF v >= 0 AND v < 64
        MOVE p-const TO small(v + 1)
    END-IF
    GOBACK.
END PROGRAM cg_int.

*> cg_kind type const: a null/false/true constant
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_atom.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 atoms BINARY-LONG OCCURS 16 TIMES.
01 bits  BINARY-DOUBLE SIGNED.
01 v     BINARY-LONG.
LINKAGE SECTION.
01 p-type  BINARY-LONG.
01 p-const BINARY-LONG.
PROCEDURE DIVISION USING p-type p-const.
    MOVE p-type TO v
    IF atoms(v) = 0
        MOVE 0 TO bits
        CALL "const_num" USING v bits atoms(v)
    END-IF
    MOVE atoms(v) TO p-const
    GOBACK.
END PROGRAM cg_atom.

*> ---------------------------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. compile_run.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 f      BINARY-LONG.
01 nd     BINARY-LONG.
01 item   BINARY-LONG.
01 st     BINARY-LONG.
01 slot   BINARY-LONG.
01 i      BINARY-LONG.
01 k      BINARY-LONG.
01 w-op   BINARY-LONG.
01 w-a    BINARY-LONG.
01 w-b    BINARY-LONG.
01 jpatch BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
LINKAGE SECTION.
01 p-root BINARY-LONG.
PROCEDURE DIVISION USING p-root.
    MOVE 0 TO g-ncode g-nvn
    PERFORM VARYING f FROM 1 BY 1 UNTIL f > g-nfunc OR g-halt NOT = 0
        MOVE f TO g-compfn
        COMPUTE fn-vars(f) = g-nvn + 1
        MOVE 0 TO fn-nlocals(f)
        COMPUTE fn-entry(f) = g-ncode + 1
        IF f = 1
            PERFORM MAIN-GLOBALS
            PERFORM HOIST-CLASSES
            MOVE n-a(p-root) TO st
            CALL "cg_stmts" USING st
            MOVE 0 TO g-lineref
            CALL "emit" USING OP-HALT 0 0
        ELSE
            CALL "cg_func" USING f
        END-IF
        CALL "cg_stmt" USING zero-n
    END-PERFORM
    GOBACK.

*> a top-level class whose parents are already known is declared before the
*> script runs (n-d = 1 on its statement); the others when their statement runs
HOIST-CLASSES.
    MOVE n-a(p-root) TO item
    PERFORM UNTIL item = 0 OR g-halt NOT = 0
        IF n-kind(item) = S-CLASS
            MOVE n-v(item) TO slot
            *> a class that uses traits is declared when its statement runs (as PHP
            *> does), so a bad trait composition is reported after earlier output
            IF slot > 0 AND uc-tlist(slot) = 0
                CALL "cls_link" USING slot i k
                IF i = 1 MOVE 1 TO n-d(item) END-IF
            END-IF
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM.

*> names reached from functions through global / $GLOBALS live in main
MAIN-GLOBALS.
    PERFORM VARYING nd FROM 1 BY 1 UNTIL nd > g-nnode
        IF n-kind(nd) = S-GLOBAL
            MOVE n-a(nd) TO item
            PERFORM UNTIL item = 0
                IF n-kind(item) = N-VAR
                    CALL "cg_slot" USING n-v(item) slot
                END-IF
                MOVE n-next(item) TO item
            END-PERFORM
        END-IF
    END-PERFORM.
END PROGRAM compile_run.

*> cg_func f: compile function f (parameters, defaults, body) at the end of the
*> code. compile_run calls it for every function; eval calls it for the
*> functions that its string declares.
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_func.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 nd     BINARY-LONG.
01 item   BINARY-LONG.
01 slot   BINARY-LONG.
01 i      BINARY-LONG.
01 k      BINARY-LONG.
01 jpatch BINARY-LONG.
01 st     BINARY-LONG.
01 v      BINARY-LONG.
01 tl     BINARY-LONG.
01 tix    BINARY-LONG.
01 tname  PIC X(48).
01 pfl    BINARY-LONG.
LINKAGE SECTION.
01 f      BINARY-LONG.
PROCEDURE DIVISION USING f.
    MOVE fn-node(f) TO nd
    IF nd = 0 GOBACK END-IF
    MOVE n-line(nd) TO g-lineref
    *> parameters take the first slots, in order
    MOVE n-a(nd) TO item
    PERFORM UNTIL item = 0
        CALL "cg_slot" USING n-a(item) slot
        PERFORM PARAM-TYPE
        MOVE n-next(item) TO item
    END-PERFORM
    *> defaults run when the argument was not passed
    MOVE n-a(nd) TO item
    MOVE 0 TO i
    PERFORM UNTIL item = 0
        ADD 1 TO i
        IF n-b(item) NOT = 0 AND n-v(item) < 2
            CALL "emit" USING OP-RECVDEF i 0
            MOVE g-ncode TO jpatch
            MOVE 0 TO k
            CALL "cg_expr" USING n-b(item) k
            *> a float parameter takes an int default as a float
            MOVE 0 TO pfl
            IF n-c(item) > 0 AND n-kind(n-b(item)) = N-INT
                MOVE SPACES TO tname
                MOVE kn-i(n-c(item)) TO tl
                IF tl > 0 AND tl <= 46
                    MOVE "|" TO tname(1:1)
                    MOVE FUNCTION LOWER-CASE(g-heap(kn-h(n-c(item)):tl)) TO tname(2:tl)
                    COMPUTE tix = tl + 2
                    MOVE "|" TO tname(tix:1)
                    MOVE 0 TO tix
                    INSPECT tname TALLYING tix FOR ALL "|float|"
                    IF tix > 0
                        MOVE 0 TO tix
                        INSPECT tname TALLYING tix FOR ALL "|int|"
                        IF tix = 0 MOVE 1 TO pfl END-IF
                    END-IF
                END-IF
            END-IF
            IF pfl = 1
                CALL "emit" USING OP-CAST T-FLOAT 0
            END-IF
            CALL "emit" USING OP-STOREP i 0
            COMPUTE c-b(jpatch) = g-ncode + 1
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM
    IF fn-gen(f) = 1
        CALL "emit" USING OP-GENSTART 0 0
    END-IF
    MOVE n-b(nd) TO st
    IF st NOT = 0
        IF n-kind(st) = S-BLOCK
            MOVE n-a(st) TO st
            CALL "cg_stmts" USING st
        ELSE
            CALL "cg_stmt" USING st
        END-IF
    END-IF
    CALL "emit" USING OP-RETNULL 0 0.
    GOBACK.

*> the parameter in slot is typed with a class that is declared in this
*> file: keep the type so that vm_invoke can check the argument
PARAM-TYPE.
    COMPUTE v = fn-vars(f) + slot - 1
    MOVE 0 TO vn-tc(v)
    IF n-c(item) > 0
        MOVE SPACES TO tname
        MOVE kn-i(n-c(item)) TO tl
        IF tl > 0 AND tl <= 48
            MOVE FUNCTION LOWER-CASE(g-heap(kn-h(n-c(item)):tl)) TO tname(1:tl)
            IF tname NOT = "mixed"
                MOVE n-c(item) TO vn-tc(v)
            END-IF
        END-IF
    END-IF.
END PROGRAM cg_func.

*> cg_stmts first: compile a statement list
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_stmts IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 st BINARY-LONG.
LINKAGE SECTION.
01 p-first BINARY-LONG.
PROCEDURE DIVISION USING p-first.
    MOVE p-first TO st
    PERFORM UNTIL st = 0 OR g-halt NOT = 0
        CALL "cg_stmt" USING st
        MOVE n-next(st) TO st
    END-PERFORM
    GOBACK.
END PROGRAM cg_stmts.

*> ---------------------------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_stmt IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
*> loop nesting and pending break/continue jumps (shared by all levels)
01 w-depth   BINARY-LONG VALUE 0.
01 loop-tab.
   05 loop-holds BINARY-LONG OCCURS 128 TIMES.   *> 1 if a value is on the stack
01 w-npatch  BINARY-LONG VALUE 0.
01 patch-tab.
   05 patch-ent OCCURS 4000 TIMES.
      10 pt-at    BINARY-LONG.
      10 pt-level BINARY-LONG.
      10 pt-cont  BINARY-LONG.
*> goto labels (per function: lb-fn = g-compfn) and the gotos still waiting for one
01 w-nlab    BINARY-LONG VALUE 0.
01 lab-tab.
   05 lab-ent OCCURS 2000 TIMES.
      10 lb-fn    BINARY-LONG.
      10 lb-name  PIC X(64).
      10 lb-pc    BINARY-LONG.
      10 lb-depth BINARY-LONG.
01 w-ngoto    BINARY-LONG VALUE 0.
01 goto-tab.
   05 goto-ent OCCURS 2000 TIMES.
      10 gt-fn    BINARY-LONG.
      10 gt-name  PIC X(64).
      10 gt-at    BINARY-LONG.
      10 gt-done  BINARY-LONG.
01 lab-save-tab.
   05 lab-save BINARY-LONG OCCURS 65 TIMES.
01 lb-cur  PIC X(64).
01 lb-l    BINARY-LONG.
01 lb-c    BINARY-LONG.
01 lb-i    BINARY-LONG.
01 lb-hit  BINARY-LONG.
01 lb-buf  PIC X(4096).
*> static declarations seen so far: (function, local slot) pairs
01 w-nsdecl  BINARY-LONG VALUE 0.
01 sdecl-tab.
   05 sdecl-ent OCCURS 20000 TIMES.
      10 sd-fn   BINARY-LONG.
      10 sd-slot BINARY-LONG.
01 sd-i     BINARY-LONG.
01 sd-hit   BINARY-LONG.
01 sd-msg   PIC X(4096).
*> try blocks around the statement being compiled, for return/break/continue
01 w-nfin    BINARY-LONG VALUE 0.
01 fin-tab.
   05 fin-ent OCCURS 64 TIMES.
      10 fin-node  BINARY-LONG.   *> finally block, 0 none
      10 fin-loop  BINARY-LONG.   *> loop depth at the try
      10 fin-open  BINARY-LONG.   *> 1 while its handler is installed
LOCAL-STORAGE SECTION.
01 me     BINARY-LONG.
01 st     BINARY-LONG.
01 e1     BINARY-LONG.
01 item   BINARY-LONG.
01 slot   BINARY-LONG.
01 gslot  BINARY-LONG.
01 sfn    BINARY-LONG.
01 k      BINARY-LONG.
01 i      BINARY-LONG.
01 n      BINARY-LONG.
01 top-at BINARY-LONG.
01 cont-at BINARY-LONG.
01 end-at BINARY-LONG.
01 j1     BINARY-LONG.
01 j2     BINARY-LONG.
01 base-np BINARY-LONG.
01 keyvar BINARY-LONG.
01 tmp    BINARY-LONG.
01 ncase  BINARY-LONG.
01 case-jmp BINARY-LONG OCCURS 200 TIMES.
01 dflt   BINARY-LONG.
01 mode-v BINARY-LONG.
01 mode-d BINARY-LONG.
01 zero-n BINARY-LONG.
01 subj-top BINARY-LONG VALUE -1.
01 clause  BINARY-LONG.
01 fin-at  BINARY-LONG.
01 unwind-to BINARY-LONG.
01 save-nfin BINARY-LONG.
01 saved-fin PIC X(768).
01 nend    BINARY-LONG.
01 end-jmps BINARY-LONG OCCURS 64 TIMES.
LINKAGE SECTION.
01 p-node BINARY-LONG.
PROCEDURE DIVISION USING p-node.
    MOVE p-node TO me
    IF me = 0
        *> called with 0 after a function: a goto left without its label is an error
        PERFORM CHECK-GOTOS
        GOBACK
    END-IF
    MOVE n-line(me) TO g-lineref
    MOVE 0 TO mode-v zero-n
    MOVE 2 TO mode-d
    EVALUATE n-kind(me)
        WHEN S-ECHO
            MOVE n-a(me) TO item
            PERFORM UNTIL item = 0
                CALL "cg_expr" USING item mode-v
                CALL "emit" USING OP-ECHO 0 0
                MOVE n-next(item) TO item
            END-PERFORM
        WHEN S-HTML
            CALL "emit" USING OP-CONST n-v(me) 0
            CALL "emit" USING OP-ECHO 0 0
        WHEN S-EXPR
            *> a bare variable as a statement is not read (PHP emits no fetch, so no warning)
            IF n-kind(n-a(me)) NOT = N-VAR
                CALL "cg_expr" USING n-a(me) mode-d
            END-IF
        WHEN S-BLOCK
            CALL "cg_stmts" USING n-a(me)
        WHEN S-IF
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-JMPF 0 0
            MOVE g-ncode TO j1
            CALL "cg_stmt" USING n-b(me)
            IF n-c(me) NOT = 0
                CALL "emit" USING OP-JMP 0 0
                MOVE g-ncode TO j2
                COMPUTE c-a(j1) = g-ncode + 1
                CALL "cg_stmt" USING n-c(me)
                COMPUTE c-a(j2) = g-ncode + 1
            ELSE
                COMPUTE c-a(j1) = g-ncode + 1
            END-IF
        WHEN S-WHILE
            COMPUTE top-at = g-ncode + 1
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-JMPF 0 0
            MOVE g-ncode TO j1
            PERFORM LOOP-ENTER
            CALL "cg_stmt" USING n-b(me)
            CALL "emit" USING OP-JMP top-at 0
            COMPUTE end-at = g-ncode + 1
            MOVE end-at TO c-a(j1)
            MOVE top-at TO cont-at
            PERFORM LOOP-LEAVE
        WHEN S-DOWHILE
            COMPUTE top-at = g-ncode + 1
            PERFORM LOOP-ENTER
            CALL "cg_stmt" USING n-b(me)
            COMPUTE cont-at = g-ncode + 1
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-JMPT top-at 0
            COMPUTE end-at = g-ncode + 1
            PERFORM LOOP-LEAVE
        WHEN S-FOR
            MOVE n-a(me) TO item
            PERFORM UNTIL item = 0
                CALL "cg_expr" USING item mode-d
                MOVE n-next(item) TO item
            END-PERFORM
            COMPUTE top-at = g-ncode + 1
            MOVE 0 TO j1
            MOVE n-b(me) TO item
            PERFORM UNTIL item = 0
                IF n-next(item) = 0
                    CALL "cg_expr" USING item mode-v
                    CALL "emit" USING OP-JMPF 0 0
                    MOVE g-ncode TO j1
                ELSE
                    CALL "cg_expr" USING item mode-d
                END-IF
                MOVE n-next(item) TO item
            END-PERFORM
            PERFORM LOOP-ENTER
            CALL "cg_stmt" USING n-d(me)
            COMPUTE cont-at = g-ncode + 1
            MOVE n-c(me) TO item
            PERFORM UNTIL item = 0
                CALL "cg_expr" USING item mode-d
                MOVE n-next(item) TO item
            END-PERFORM
            CALL "emit" USING OP-JMP top-at 0
            COMPUTE end-at = g-ncode + 1
            IF j1 NOT = 0 MOVE end-at TO c-a(j1) END-IF
            PERFORM LOOP-LEAVE
        WHEN S-FOREACH
            PERFORM DO-FOREACH
        WHEN S-SWITCH
            PERFORM DO-SWITCH
        WHEN S-BREAK
            MOVE 0 TO keyvar
            PERFORM DO-BREAK
        WHEN S-CONTINUE
            MOVE 1 TO keyvar
            PERFORM DO-BREAK
        WHEN S-RETURN
            IF n-a(me) = 0 AND fn-rtyp(g-compfn) = 2
                CALL "rt_fatal_msg" USING "A function with return type must return a value (did you mean ""return null;"" instead of ""return;""?)\"
            END-IF
            IF n-a(me) = 0 AND fn-rtyp(g-compfn) = 1
                CALL "rt_fatal_msg" USING "A function with return type must return a value\"
            END-IF
            IF n-a(me) NOT = 0
                *> in a generator, return gives the generator's return value:
                *> the by-reference rule (yield &) does not apply to it
                IF fn-retref(g-compfn) = 1 AND fn-gen(g-compfn) = 0
                    *> by-reference return: variables give their box
                    EVALUATE TRUE
                        WHEN n-kind(n-a(me)) = N-VAR OR n-kind(n-a(me)) = N-DIM
                            CALL "cg_ref" USING n-a(me)
                        WHEN n-kind(n-a(me)) = N-CALL OR n-kind(n-a(me)) = N-SCALL OR n-kind(n-a(me)) = N-METHOD
                            CALL "cg_expr" USING n-a(me) mode-v
                            CALL "emit" USING OP-TAKERET 1 0
                        WHEN OTHER
                            CALL "cg_expr" USING n-a(me) mode-v
                            CALL "emit" USING OP-TAKERET 2 0
                    END-EVALUATE
                    IF fn-rstr(g-compfn) = 1
                        *> a ": string" return type coerces the referenced value
                        CALL "emit" USING OP-CAST T-STRING 0
                    END-IF
                ELSE
                    CALL "cg_expr" USING n-a(me) mode-v
                    IF fn-rstr(g-compfn) = 1
                        *> a declared ": string" return type converts the value
                        CALL "emit" USING OP-CAST T-STRING 0
                    END-IF
                END-IF
            END-IF
            IF w-nfin > 0
                *> leave the try blocks, running their finally blocks
                IF n-a(me) NOT = 0
                    CALL "cg_temp" USING tmp
                    CALL "emit" USING OP-STOREP tmp 0
                END-IF
                MOVE 0 TO unwind-to
                PERFORM LEAVE-TRIES
                IF n-a(me) NOT = 0
                    CALL "emit" USING OP-LOAD tmp 0
                END-IF
            END-IF
            IF n-a(me) = 0
                CALL "emit" USING OP-RETNULL 0 0
            ELSE
                CALL "emit" USING OP-RET 0 0
            END-IF
        WHEN S-GLOBAL
            MOVE n-a(me) TO item
            PERFORM UNTIL item = 0
                IF n-kind(item) = N-VAR
                    CALL "cg_slot" USING n-v(item) slot
                    IF g-compfn NOT = 1
                        *> look the name up in main's table
                        MOVE g-compfn TO sfn
                        MOVE 1 TO g-compfn
                        CALL "cg_slot" USING n-v(item) gslot
                        MOVE sfn TO g-compfn
                        CALL "emit" USING OP-GLOBALBIND slot gslot
                    END-IF
                END-IF
                MOVE n-next(item) TO item
            END-PERFORM
        WHEN S-STATIC
            MOVE n-a(me) TO item
            PERFORM UNTIL item = 0
                IF g-nstat >= 19999
                    CALL "rt_fatal_msg" USING "too many static variables\"
                    EXIT PERFORM
                END-IF
                ADD 1 TO g-nstat
                MOVE g-nstat TO n
                CALL "cg_slot" USING n-a(item) slot
                MOVE 0 TO sd-hit
                PERFORM VARYING sd-i FROM 1 BY 1 UNTIL sd-i > w-nsdecl
                    IF sd-fn(sd-i) = g-compfn AND sd-slot(sd-i) = slot
                        MOVE 1 TO sd-hit
                    END-IF
                END-PERFORM
                IF sd-hit = 1
                    MOVE g-lineref TO g-line
                    MOVE SPACES TO sd-msg
                    MOVE n-a(item) TO k
                    STRING "Duplicate declaration of static variable $"
                           DELIMITED BY SIZE
                           g-heap(kn-h(k):kn-i(k)) DELIMITED BY SIZE
                           "\" DELIMITED BY SIZE
                           INTO sd-msg
                    CALL "rt_fatal_msg" USING sd-msg
                    EXIT PERFORM
                END-IF
                IF w-nsdecl < 20000
                    ADD 1 TO w-nsdecl
                    MOVE g-compfn TO sd-fn(w-nsdecl)
                    MOVE slot TO sd-slot(w-nsdecl)
                END-IF
                CALL "emit" USING OP-STATICCHK n 0
                MOVE g-ncode TO j1
                IF n-b(item) = 0
                    MOVE T-NULL TO k
                    CALL "cg_atom" USING k i
                    CALL "emit" USING OP-CONST i 0
                ELSE
                    CALL "cg_expr" USING n-b(item) mode-v
                END-IF
                CALL "emit" USING OP-STATICSET n 0
                COMPUTE c-b(j1) = g-ncode + 1
                CALL "emit" USING OP-STATICBIND slot n
                MOVE n-next(item) TO item
            END-PERFORM
        WHEN S-UNSET
            MOVE n-a(me) TO item
            PERFORM UNTIL item = 0
                EVALUATE n-kind(item)
                    WHEN N-VAR
                        CALL "cg_gcheck" USING item
                        CALL "cg_slot" USING n-v(item) slot
                        CALL "emit" USING OP-UNSETVAR slot 0
                    WHEN N-DIM
                        CALL "cg_lval" USING n-a(item) n
                        IF n-b(item) NOT = 0
                            CALL "cg_expr" USING n-b(item) mode-v
                            ADD 1 TO n
                            CALL "emit" USING OP-UNSETDIM n 0
                        END-IF
                    WHEN N-VARVAR
                        *> unset($$x) and unset(${'x'}): the variable's location, no keys
                        CALL "cg_lval" USING item n
                        CALL "emit" USING OP-UNSETDIM n 0
                    WHEN N-PROP
                        *> unset($o->p): the object, then the name
                        CALL "cg_expr" USING n-a(item) mode-v
                        CALL "cg_member" USING item
                        CALL "emit" USING OP-UNSETPROP 0 0
                    WHEN OTHER
                        CALL "unsupported" USING "unset of this expression\"
                END-EVALUATE
                MOVE n-next(item) TO item
            END-PERFORM
        WHEN S-CONST
            MOVE n-a(me) TO item
            PERFORM UNTIL item = 0
                CALL "cg_expr" USING n-b(item) mode-v
                CALL "emit" USING OP-DECLCONST n-a(item) 0
                MOVE n-next(item) TO item
            END-PERFORM
        WHEN S-TRY
            PERFORM DO-TRY
        WHEN S-THROW
            CALL "cg_expr" USING n-a(me) mode-d
        WHEN S-CLASS
            IF n-d(me) = 0 AND n-v(me) > 0
                CALL "emit" USING OP-DECLCLASS n-v(me) 0
            END-IF
        WHEN S-LABEL
            PERFORM DO-LABEL
        WHEN S-GOTO
            PERFORM DO-GOTO
        WHEN S-FUNC WHEN S-NOP WHEN S-DECLARE
            CONTINUE
        WHEN OTHER
            *> an expression used directly as a statement
            CALL "cg_expr" USING me mode-d
    END-EVALUATE
    GOBACK.

LOOP-ENTER.
    IF w-depth >= 127
        CALL "rt_fatal_msg" USING "loops nested too deeply\"
        GOBACK
    END-IF
    ADD 1 TO w-depth
    MOVE 0 TO loop-holds(w-depth).

*> patch this level's jumps: break -> end-at, continue -> cont-at
LOOP-LEAVE.
    PERFORM VARYING i FROM w-npatch BY -1 UNTIL i < 1
        IF pt-level(i) = w-depth
            IF pt-cont(i) = 1
                MOVE cont-at TO c-a(pt-at(i))
            ELSE
                MOVE end-at TO c-a(pt-at(i))
            END-IF
            MOVE patch-ent(w-npatch) TO patch-ent(i)
            SUBTRACT 1 FROM w-npatch
        END-IF
    END-PERFORM
    SUBTRACT 1 FROM w-depth.

*> close the handlers of try blocks deeper than loop level unwind-to (0: all)
*> and run their finally blocks, innermost first
LEAVE-TRIES.
    MOVE w-nfin TO save-nfin
    *> a try inside a finally block reuses the entries above the top
    MOVE fin-tab TO saved-fin
    PERFORM UNTIL w-nfin = 0
        IF unwind-to > 0 AND fin-loop(w-nfin) < unwind-to EXIT PERFORM END-IF
        IF fin-open(w-nfin) = 1 CALL "emit" USING OP-TRYEND 0 0 END-IF
        MOVE fin-node(w-nfin) TO fin-at
        SUBTRACT 1 FROM w-nfin
        IF fin-at NOT = 0 CALL "cg_stmt" USING fin-at END-IF
    END-PERFORM
    MOVE saved-fin TO fin-tab
    MOVE save-nfin TO w-nfin.

*> n-a try block, n-b catch clauses (n-v types, n-a variable, n-b block),
*> n-c finally block
DO-TRY.
    IF w-nfin >= 64
        CALL "unsupported" USING "try nested too deeply\"
        EXIT PARAGRAPH
    END-IF
    MOVE 0 TO nend
    CALL "emit" USING OP-TRYBEGIN 0 0
    MOVE g-ncode TO j1
    ADD 1 TO w-nfin
    MOVE n-c(me) TO fin-node(w-nfin)
    MOVE w-depth TO fin-loop(w-nfin)
    MOVE 1 TO fin-open(w-nfin)
    CALL "cg_stmt" USING n-a(me)
    MOVE 0 TO fin-open(w-nfin)
    CALL "emit" USING OP-TRYEND 0 0
    PERFORM RUN-FINALLY
    PERFORM JUMP-TO-END
    COMPUTE c-a(j1) = g-ncode + 1
    *> here the exception object is on the stack
    MOVE n-b(me) TO clause
    PERFORM UNTIL clause = 0
        CALL "emit" USING OP-CATCHTEST n-v(clause) 0
        MOVE g-ncode TO j2
        IF n-a(clause) NOT = 0
            CALL "cg_slot" USING n-a(clause) slot
            CALL "emit" USING OP-STOREP slot 0
        ELSE
            CALL "emit" USING OP-POP 0 0
        END-IF
        IF n-c(me) NOT = 0
            *> an exception inside the catch still runs finally
            CALL "emit" USING OP-TRYBEGIN 0 0
            MOVE g-ncode TO top-at
            MOVE 1 TO fin-open(w-nfin)
        END-IF
        CALL "cg_stmt" USING n-b(clause)
        IF n-c(me) NOT = 0
            MOVE 0 TO fin-open(w-nfin)
            CALL "emit" USING OP-TRYEND 0 0
            PERFORM RUN-FINALLY
            PERFORM JUMP-TO-END
            COMPUTE c-a(top-at) = g-ncode + 1
            PERFORM RUN-FINALLY
            CALL "emit" USING OP-RETHROW 0 0
        ELSE
            PERFORM JUMP-TO-END
        END-IF
        COMPUTE c-b(j2) = g-ncode + 1
        MOVE n-next(clause) TO clause
    END-PERFORM
    PERFORM RUN-FINALLY
    CALL "emit" USING OP-RETHROW 0 0
    SUBTRACT 1 FROM w-nfin
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nend
        MOVE end-jmps(i) TO n
        COMPUTE c-a(n) = g-ncode + 1
    END-PERFORM.

RUN-FINALLY.
    IF fin-node(w-nfin) NOT = 0
        MOVE fin-node(w-nfin) TO fin-at
        MOVE fin-tab TO saved-fin
        SUBTRACT 1 FROM w-nfin
        *> each copy of a finally block is a scope of its own: its labels are dropped after it
        MOVE w-nlab TO lab-save(w-nfin + 1)
        CALL "cg_stmt" USING fin-at
        MOVE lab-save(w-nfin + 1) TO w-nlab
        ADD 1 TO w-nfin
        MOVE saved-fin TO fin-tab
    END-IF.

JUMP-TO-END.
    IF nend < 64
        CALL "emit" USING OP-JMP 0 0
        ADD 1 TO nend
        MOVE g-ncode TO end-jmps(nend)
    END-IF.

*> lb-cur, lb-l: the name of the label or goto whose constant is lb-c
LABEL-NAME.
    MOVE kn-i(lb-c) TO lb-l
    IF lb-l > 64 MOVE 64 TO lb-l END-IF
    MOVE SPACES TO lb-cur
    IF lb-l > 0
        MOVE g-heap(kn-h(lb-c):lb-l) TO lb-cur(1:lb-l)
    END-IF.

*> lb-hit: index in lab-tab of label lb-cur of this function, or 0
FIND-LABEL.
    MOVE 0 TO lb-hit
    PERFORM VARYING lb-i FROM 1 BY 1 UNTIL lb-i > w-nlab OR lb-hit NOT = 0
        IF lb-fn(lb-i) = g-compfn AND lb-name(lb-i) = lb-cur
            MOVE lb-i TO lb-hit
        END-IF
    END-PERFORM.

DO-LABEL.
    MOVE n-v(me) TO lb-c
    PERFORM LABEL-NAME
    PERFORM FIND-LABEL
    IF lb-hit NOT = 0
        MOVE SPACES TO lb-buf
        STRING "Label '" DELIMITED BY SIZE
               lb-cur(1:lb-l) DELIMITED BY SIZE
               "' already defined" DELIMITED BY SIZE
               "\" DELIMITED BY SIZE
          INTO lb-buf
        MOVE n-line(me) TO g-line
        CALL "rt_fatal_msg" USING lb-buf
        EXIT PARAGRAPH
    END-IF
    IF w-nlab < 2000
        ADD 1 TO w-nlab
        MOVE g-compfn TO lb-fn(w-nlab)
        MOVE lb-cur TO lb-name(w-nlab)
        COMPUTE lb-pc(w-nlab) = g-ncode + 1
        MOVE w-depth TO lb-depth(w-nlab)
    END-IF
    *> gotos that came before this label jump here now
    PERFORM VARYING lb-i FROM 1 BY 1 UNTIL lb-i > w-ngoto
        IF gt-done(lb-i) = 0 AND gt-fn(lb-i) = g-compfn AND gt-name(lb-i) = lb-cur
            COMPUTE c-a(gt-at(lb-i)) = g-ncode + 1
            MOVE 1 TO gt-done(lb-i)
        END-IF
    END-PERFORM.

DO-GOTO.
    MOVE n-v(me) TO lb-c
    PERFORM LABEL-NAME
    PERFORM FIND-LABEL
    IF lb-hit NOT = 0
        *> backward jump: drop the iterators of the loops being left
        PERFORM VARYING i FROM w-depth BY -1 UNTIL i <= lb-depth(lb-hit)
            IF loop-holds(i) = 1 CALL "emit" USING OP-POP 0 0 END-IF
        END-PERFORM
        CALL "emit" USING OP-JMP lb-pc(lb-hit) 0
    ELSE
        *> forward jump: patched when the label is defined
        CALL "emit" USING OP-JMP 0 0
        IF w-ngoto < 2000
            ADD 1 TO w-ngoto
            MOVE g-compfn TO gt-fn(w-ngoto)
            MOVE lb-cur TO gt-name(w-ngoto)
            MOVE g-ncode TO gt-at(w-ngoto)
            MOVE 0 TO gt-done(w-ngoto)
        END-IF
    END-IF.

*> after a function: report the first goto of it that has no label
CHECK-GOTOS.
    MOVE 0 TO lb-hit
    PERFORM VARYING lb-i FROM 1 BY 1 UNTIL lb-i > w-ngoto OR lb-hit NOT = 0
        IF gt-done(lb-i) = 0 AND gt-fn(lb-i) = g-compfn
            MOVE lb-i TO lb-hit
        END-IF
    END-PERFORM
    IF lb-hit NOT = 0
        MOVE SPACES TO lb-buf
        STRING "'goto' to undefined label '" DELIMITED BY SIZE
               gt-name(lb-hit) DELIMITED BY SPACE
               "'" DELIMITED BY SIZE
               "\" DELIMITED BY SIZE
          INTO lb-buf
        CALL "rt_fatal_msg" USING lb-buf
    END-IF.

DO-BREAK.
    MOVE n-v(me) TO n
    IF n < 1 MOVE 1 TO n END-IF
    IF n > w-depth
        CALL "unsupported" USING "break outside loop\"
        EXIT PARAGRAPH
    END-IF
    COMPUTE k = w-depth - n + 1
    IF w-nfin > 0
        MOVE k TO unwind-to
        PERFORM LEAVE-TRIES
    END-IF
    *> drop iterator / subject values of the loops being left
    PERFORM VARYING i FROM w-depth BY -1 UNTIL i <= k
        IF loop-holds(i) = 1 CALL "emit" USING OP-POP 0 0 END-IF
    END-PERFORM
    CALL "emit" USING OP-JMP 0 0
    IF w-npatch < 4000
        ADD 1 TO w-npatch
        MOVE g-ncode TO pt-at(w-npatch)
        MOVE k TO pt-level(w-npatch)
        MOVE keyvar TO pt-cont(w-npatch)
    END-IF.

DO-FOREACH.
    IF n-b(me) NOT = 0
        IF n-kind(n-b(me)) = N-REF
            MOVE g-lineref TO g-line
            CALL "rt_fatal_msg" USING "Key element cannot be a reference\"
        END-IF
    END-IF
    IF n-v(me) = 1 AND n-kind(n-a(me)) = N-CALL
        *> foreach by reference over a call: the result is on top of the
        *> stack, and a by-reference return iterates the box it names
        CALL "cg_expr" USING n-a(me) mode-v
        CALL "emit" USING OP-FERESETREF subj-top 0
    ELSE
        IF n-v(me) = 1
            CALL "cg_lval" USING n-a(me) n
            CALL "emit" USING OP-FERESETREF n 0
        ELSE
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-FERESET 0 0
        END-IF
    END-IF
    MOVE g-ncode TO j2
    COMPUTE top-at = g-ncode + 1
    MOVE 0 TO keyvar
    IF n-b(me) NOT = 0 MOVE 1 TO keyvar END-IF
    IF n-v(me) = 1
        CALL "emit" USING OP-FEFETCHREF 0 keyvar
    ELSE
        CALL "emit" USING OP-FEFETCH 0 keyvar
    END-IF
    MOVE g-ncode TO j1
    *> fetch pushes [key] value; value is on top
    MOVE n-c(me) TO e1
    IF n-v(me) = 1
        IF n-kind(e1) = N-VAR
            CALL "cg_gcheck" USING e1
            CALL "cg_slot" USING n-v(e1) slot
            CALL "emit" USING OP-BINDREF slot 0
            CALL "emit" USING OP-POP 0 0
        ELSE
            CALL "unsupported" USING "foreach by reference into this target\"
        END-IF
    ELSE
        IF n-kind(e1) = N-VAR
            CALL "cg_gcheck" USING e1
            CALL "cg_slot" USING n-v(e1) slot
            CALL "emit" USING OP-STOREP slot 0
        ELSE
            CALL "cg_temp" USING tmp
            CALL "emit" USING OP-STOREP tmp 0
            CALL "cg_assign" USING e1 zero-n tmp mode-d
        END-IF
    END-IF
    IF keyvar = 1
        MOVE n-b(me) TO e1
        IF n-kind(e1) = N-VAR
            CALL "cg_gcheck" USING e1
            CALL "cg_slot" USING n-v(e1) slot
            CALL "emit" USING OP-STOREP slot 0
        ELSE
            CALL "cg_temp" USING tmp
            CALL "emit" USING OP-STOREP tmp 0
            CALL "cg_assign" USING e1 zero-n tmp mode-d
        END-IF
    END-IF
    PERFORM LOOP-ENTER
    MOVE 1 TO loop-holds(w-depth)
    CALL "cg_stmt" USING n-d(me)
    CALL "emit" USING OP-JMP top-at 0
    COMPUTE cont-at = top-at
    COMPUTE end-at = g-ncode + 1
    MOVE end-at TO c-a(j1)
    MOVE end-at TO c-b(j2)
    PERFORM LOOP-LEAVE
    CALL "emit" USING OP-POP 0 0.

DO-SWITCH.
    CALL "cg_expr" USING n-a(me) mode-v
    MOVE n-b(me) TO item
    MOVE 0 TO ncase dflt
    PERFORM UNTIL item = 0
        IF ncase >= 200
            CALL "unsupported" USING "switch with more than 200 cases\"
            EXIT PERFORM
        END-IF
        ADD 1 TO ncase
        IF n-a(item) = 0
            MOVE ncase TO dflt
        ELSE
            CALL "cg_expr" USING n-a(item) mode-v
            CALL "emit" USING OP-CASEEQ 0 0
            CALL "emit" USING OP-JMPT 0 0
            MOVE g-ncode TO case-jmp(ncase)
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM
    CALL "emit" USING OP-JMP 0 0
    MOVE g-ncode TO j2
    PERFORM LOOP-ENTER
    MOVE 1 TO loop-holds(w-depth)
    MOVE n-b(me) TO item
    MOVE 0 TO n
    PERFORM UNTIL item = 0 OR n >= 200
        ADD 1 TO n
        COMPUTE k = g-ncode + 1
        IF n = dflt
            MOVE k TO c-a(j2)
        ELSE
            MOVE k TO c-a(case-jmp(n))
        END-IF
        CALL "cg_stmts" USING n-b(item)
        MOVE n-next(item) TO item
    END-PERFORM
    COMPUTE end-at = g-ncode + 1
    MOVE end-at TO cont-at
    IF dflt = 0 MOVE end-at TO c-a(j2) END-IF
    PERFORM LOOP-LEAVE
    CALL "emit" USING OP-POP 0 0.
END PROGRAM cg_stmt.

*> ---------------------------------------------------------------------------
*> cg_lval node nkeys: push a location and the keys that lead into it
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_lval IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 me    BINARY-LONG.
01 base-n BINARY-LONG.
01 slot  BINARY-LONG.
01 mode-v BINARY-LONG.
01 is-globals BINARY-LONG.
01 kc    BINARY-LONG.
01 zero-n BINARY-LONG.
LINKAGE SECTION.
01 p-node  BINARY-LONG.
01 p-nkeys BINARY-LONG.
PROCEDURE DIVISION USING p-node p-nkeys.
    MOVE p-node TO me
    MOVE 0 TO p-nkeys mode-v zero-n
    EVALUATE n-kind(me)
        WHEN N-VAR
            CALL "cg_slot" USING n-v(me) slot
            CALL "emit" USING OP-BASEL slot 0
        WHEN N-VARVAR
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-BASEVV 0 0
        WHEN N-DIM
            MOVE n-a(me) TO base-n
            MOVE 0 TO is-globals
            IF n-kind(base-n) = N-VAR AND n-b(me) NOT = 0
                IF kn-i(n-v(base-n)) = 7
                    IF g-heap(kn-h(n-v(base-n)):7) = "GLOBALS"
                        MOVE 1 TO is-globals
                    END-IF
                END-IF
            END-IF
            IF is-globals = 1
                CALL "cg_expr" USING n-b(me) mode-v
                CALL "emit" USING OP-BASEG 0 0
            ELSE
                CALL "cg_lval" USING base-n p-nkeys
                IF n-b(me) = 0
                    CALL "emit" USING OP-APPENDKEY 0 0
                ELSE
                    CALL "cg_expr" USING n-b(me) mode-v
                END-IF
                ADD 1 TO p-nkeys
            END-IF
        WHEN N-PROP
            MOVE 0 TO mode-v
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "cg_member" USING me
            CALL "emit" USING OP-PROPLOC 0 0
        WHEN N-SPROP
            CALL "cg_clsop" USING n-a(me) kc
            CALL "cg_member" USING me
            CALL "emit" USING OP-SPROPLOC kc 0
        WHEN OTHER
            *> a value that is not a variable: work on a temporary copy
            CALL "cg_expr" USING me mode-v
            CALL "cg_temp" USING slot
            CALL "emit" USING OP-STOREP slot 0
            CALL "emit" USING OP-BASEL slot 0
    END-EVALUATE
    GOBACK.
END PROGRAM cg_lval.

*> cg_ref node: push a reference (T-REF) to an lvalue
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_ref IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 me    BINARY-LONG.
01 n     BINARY-LONG.
01 slot  BINARY-LONG.
LINKAGE SECTION.
01 p-node BINARY-LONG.
PROCEDURE DIVISION USING p-node.
    MOVE p-node TO me
    IF n-kind(me) = N-VAR
        CALL "cg_slot" USING n-v(me) slot
        CALL "emit" USING OP-LOADREF slot 0
    ELSE
        CALL "cg_lval" USING me n
        CALL "emit" USING OP-REFDIM n 0
    END-IF
    GOBACK.
END PROGRAM cg_ref.

*> cg_assign target value-node temp-slot mode: assign value-node (or the temp
*> when value-node is 0) to target. mode 2 leaves nothing on the stack.
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_assign IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 me    BINARY-LONG.
01 val   BINARY-LONG.
01 tmp   BINARY-LONG.
01 src   BINARY-LONG.
01 elem  BINARY-LONG.
01 slot  BINARY-LONG.
01 n     BINARY-LONG.
01 idx   BINARY-LONG.
01 kc    BINARY-LONG.
01 item  BINARY-LONG.
01 mode-v BINARY-LONG.
01 mode-d BINARY-LONG.
01 zero-n BINARY-LONG.
LINKAGE SECTION.
01 p-target BINARY-LONG.
01 p-value  BINARY-LONG.
01 p-temp   BINARY-LONG.
01 p-mode   BINARY-LONG.
PROCEDURE DIVISION USING p-target p-value p-temp p-mode.
    MOVE p-target TO me
    MOVE p-value TO val
    MOVE p-temp TO src
    MOVE 0 TO mode-v zero-n
    MOVE 2 TO mode-d
    EVALUATE n-kind(me)
        WHEN N-VAR
            CALL "cg_gcheck" USING me
            *> $this cannot be assigned: the fatal is raised when the store runs
            IF kn-i(n-v(me)) = 4
                IF g-heap(kn-h(n-v(me)):4) = "this"
                    CALL "emit" USING OP-UNSUPPORTED 11 0
                END-IF
            END-IF
            PERFORM PUSH-VALUE
            CALL "cg_slot" USING n-v(me) slot
            IF p-mode = 2
                CALL "emit" USING OP-STOREP slot 0
            ELSE
                CALL "emit" USING OP-STORE slot 0
            END-IF
        WHEN N-ARRAY WHEN N-LIST
            PERFORM PUSH-VALUE
            CALL "cg_temp" USING tmp
            CALL "emit" USING OP-STORE tmp 0
            MOVE n-a(me) TO item
            MOVE 0 TO idx
            PERFORM UNTIL item = 0
                *> an empty slot in list() has no target
                IF n-b(item) NOT = 0
                    CALL "emit" USING OP-LOAD tmp 0
                    IF n-a(item) NOT = 0
                        CALL "cg_expr" USING n-a(item) mode-v
                    ELSE
                        CALL "cg_int" USING idx kc
                        CALL "emit" USING OP-CONST kc 0
                    END-IF
                    *> a = 1: the item is by-reference (list(&$x))
                    IF n-v(item) = 1
                        CALL "emit" USING OP-LISTFETCH 1 0
                    ELSE
                        CALL "emit" USING OP-LISTFETCH 0 0
                    END-IF
                    CALL "cg_temp" USING elem
                    CALL "emit" USING OP-STOREP elem 0
                    CALL "cg_assign" USING n-b(item) zero-n elem mode-d
                END-IF
                ADD 1 TO idx
                MOVE n-next(item) TO item
            END-PERFORM
            IF p-mode = 2 CALL "emit" USING OP-POP 0 0 END-IF
        WHEN N-PROP
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "cg_member" USING me
            PERFORM PUSH-VALUE
            CALL "emit" USING OP-PROPSET 0 0
            IF p-mode = 2 CALL "emit" USING OP-POP 0 0 END-IF
        WHEN N-DIM WHEN N-VARVAR WHEN N-SPROP
            CALL "cg_lval" USING me n
            PERFORM PUSH-VALUE
            CALL "emit" USING OP-ASSIGNDIM n 0
            IF p-mode = 2 CALL "emit" USING OP-POP 0 0 END-IF
        WHEN OTHER
            CALL "emit" USING OP-UNSUPPORTED 4 0
    END-EVALUATE
    GOBACK.

PUSH-VALUE.
    IF val NOT = 0
        CALL "cg_expr" USING val mode-v
    ELSE
        CALL "emit" USING OP-LOAD src 0
    END-IF.
END PROGRAM cg_assign.

*> ---------------------------------------------------------------------------
*> cg_expr node mode: mode 0 push value, 1 quiet fetch (isset, ??), 2 discard
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_expr IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 w-lower PIC X(64).
01 w-name  PIC X(72).
*> nullsafe short-circuit jumps (to the end of the whole chain): the
*> caller sets nsj-inch right before compiling the object of a -> or []
01 nsj-inch BINARY-LONG VALUE 0.
01 nsj-n    BINARY-LONG VALUE 0.
01 nsj-at   BINARY-LONG OCCURS 256 TIMES.
LOCAL-STORAGE SECTION.
01 me     BINARY-LONG.
01 md     BINARY-LONG.
01 my-inch BINARY-LONG.
01 sv-nsj  BINARY-LONG.
01 done-d BINARY-LONG.
01 item   BINARY-LONG.
01 sub    BINARY-LONG.
01 slot   BINARY-LONG.
01 n      BINARY-LONG.
01 k      BINARY-LONG.
01 kc     BINARY-LONG.
01 t      BINARY-LONG.
01 j1     BINARY-LONG.
01 j2     BINARY-LONG.
01 narm   BINARY-LONG.
01 njmp   BINARY-LONG.
01 arm-jmp BINARY-LONG OCCURS 128 TIMES.
01 end-jmp BINARY-LONG OCCURS 128 TIMES.
01 dflt   BINARY-LONG.
01 i      BINARY-LONG.
01 l      BINARY-LONG.
01 opv    BINARY-LONG.
01 fx     BINARY-LONG.
01 mode-v BINARY-LONG.
01 mode-q BINARY-LONG.
01 mode-d BINARY-LONG.
01 zero-n BINARY-LONG.
01 tname  PIC X(64).
LINKAGE SECTION.
01 p-node BINARY-LONG.
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING p-node p-mode.
    MOVE p-node TO me
    MOVE p-mode TO md
    MOVE nsj-inch TO my-inch
    MOVE 0 TO nsj-inch
    MOVE nsj-n TO sv-nsj
    MOVE 0 TO done-d mode-v zero-n
    MOVE 1 TO mode-q
    MOVE 2 TO mode-d
    IF me = 0
        MOVE T-NULL TO t
        CALL "cg_atom" USING t kc
        CALL "emit" USING OP-CONST kc 0
        GOBACK
    END-IF
    IF n-line(me) > 0 MOVE n-line(me) TO g-lineref END-IF
    EVALUATE n-kind(me)
        WHEN N-INT WHEN N-FLOAT WHEN N-STR
            CALL "emit" USING OP-CONST n-v(me) 0
        WHEN N-TRUE
            MOVE T-TRUE TO t PERFORM PUSH-ATOM
        WHEN N-FALSE
            MOVE T-FALSE TO t PERFORM PUSH-ATOM
        WHEN N-NULL
            MOVE T-NULL TO t PERFORM PUSH-ATOM
        WHEN N-VAR
            PERFORM DO-VAR
        WHEN N-VARVAR
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-LOADVV md 0
        WHEN N-ARRAY
            PERFORM DO-ARRAY
        WHEN N-BIN
            IF n-kind(n-a(me)) = N-VAR
                    AND n-kind(n-b(me)) NOT = N-VAR
                    AND n-kind(n-b(me)) NOT = N-INT
                    AND n-kind(n-b(me)) NOT = N-FLOAT
                    AND n-kind(n-b(me)) NOT = N-STR
                    AND n-kind(n-b(me)) NOT = N-NULL
                    AND n-kind(n-b(me)) NOT = N-TRUE
                    AND n-kind(n-b(me)) NOT = N-FALSE
                *> PHP reads a plain variable on the left after the right
                *> operand has run: push right, then left, and swap (vb 1)
                CALL "cg_expr" USING n-b(me) mode-v
                CALL "cg_expr" USING n-a(me) mode-v
                CALL "emit" USING OP-BIN n-v(me) 1
            ELSE
                CALL "cg_expr" USING n-a(me) mode-v
                CALL "cg_expr" USING n-b(me) mode-v
                CALL "emit" USING OP-BIN n-v(me) 0
            END-IF
        WHEN N-UN
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-UN n-v(me) 0
        WHEN N-LOGXOR
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-BOOL 0 0
            CALL "cg_expr" USING n-b(me) mode-v
            CALL "emit" USING OP-BOOL 0 0
            MOVE B-NE TO opv
            CALL "emit" USING OP-BIN opv 0
        WHEN N-AND WHEN N-OR
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-BOOL 0 0
            IF n-kind(me) = N-AND
                CALL "emit" USING OP-JMPFK 0 0
            ELSE
                CALL "emit" USING OP-JMPTK 0 0
            END-IF
            MOVE g-ncode TO j1
            CALL "cg_expr" USING n-b(me) mode-v
            CALL "emit" USING OP-BOOL 0 0
            COMPUTE c-a(j1) = g-ncode + 1
        WHEN N-COALESCE
            CALL "cg_expr" USING n-a(me) mode-q
            CALL "emit" USING OP-JMPNNK 0 0
            MOVE g-ncode TO j1
            CALL "cg_expr" USING n-b(me) mode-v
            COMPUTE c-a(j1) = g-ncode + 1
        WHEN N-TERNARY
            CALL "cg_expr" USING n-a(me) mode-v
            IF n-b(me) = 0
                CALL "emit" USING OP-JMPTK 0 0
                MOVE g-ncode TO j1
                CALL "cg_expr" USING n-c(me) mode-v
                COMPUTE c-a(j1) = g-ncode + 1
            ELSE
                CALL "emit" USING OP-JMPF 0 0
                MOVE g-ncode TO j1
                CALL "cg_expr" USING n-b(me) mode-v
                CALL "emit" USING OP-JMP 0 0
                MOVE g-ncode TO j2
                COMPUTE c-a(j1) = g-ncode + 1
                CALL "cg_expr" USING n-c(me) mode-v
                COMPUTE c-a(j2) = g-ncode + 1
            END-IF
        WHEN N-ASSIGN
            CALL "cg_assign" USING n-a(me) n-b(me) zero-n md
            IF md = 2 MOVE 1 TO done-d END-IF
        WHEN N-ASSIGNREF
            PERFORM DO-ASSIGNREF
        WHEN N-COMPOUND
            PERFORM DO-COMPOUND
        WHEN N-PREINC
            MOVE 0 TO k PERFORM DO-INCDEC
        WHEN N-PREDEC
            MOVE 1 TO k PERFORM DO-INCDEC
        WHEN N-POSTINC
            MOVE 2 TO k PERFORM DO-INCDEC
        WHEN N-POSTDEC
            MOVE 3 TO k PERFORM DO-INCDEC
        WHEN N-DIM
            IF n-b(me) = 0
                CALL "rt_fatal_msg" USING "Cannot use [] for reading\"
            END-IF
            IF md = 2 MOVE 0 TO md END-IF
            MOVE 1 TO nsj-inch
            CALL "cg_expr" USING n-a(me) md
            CALL "cg_expr" USING n-b(me) mode-v
            IF p-mode = 1
                CALL "emit" USING OP-FETCHDIMQ 0 0
            ELSE
                CALL "emit" USING OP-FETCHDIM 0 0
            END-IF
            IF my-inch = 0 AND nsj-n > sv-nsj
                COMPUTE i = sv-nsj + 1
                PERFORM UNTIL i > nsj-n
                    COMPUTE c-a(nsj-at(i)) = g-ncode + 1
                    ADD 1 TO i
                END-PERFORM
                MOVE sv-nsj TO nsj-n
            END-IF
        WHEN N-CALL
            CALL "cg_call" USING me
        WHEN N-CLOSURE
            PERFORM DO-CLOSURE
        WHEN N-ISSET
            MOVE n-a(me) TO item
            MOVE 0 TO njmp
            PERFORM UNTIL item = 0
                CALL "cg_expr" USING n-a(item) mode-q
                *> the last fetch of isset() only asks offsetExists()
                IF c-op(g-ncode) = OP-FETCHDIMQ
                    MOVE 1 TO c-a(g-ncode)
                END-IF
                CALL "emit" USING OP-ISSET 0 0
                IF n-next(item) NOT = 0 AND njmp < 128
                    CALL "emit" USING OP-JMPFK 0 0
                    ADD 1 TO njmp
                    MOVE g-ncode TO end-jmp(njmp)
                END-IF
                MOVE n-next(item) TO item
            END-PERFORM
            PERFORM VARYING i FROM 1 BY 1 UNTIL i > njmp
                COMPUTE c-a(end-jmp(i)) = g-ncode + 1
            END-PERFORM
        WHEN N-EMPTY
            CALL "cg_expr" USING n-a(me) mode-q
            CALL "emit" USING OP-EMPTY 0 0
        WHEN N-PRINT
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-ECHO 0 0
            IF md NOT = 2
                MOVE 1 TO t
                CALL "cg_int" USING t kc
                CALL "emit" USING OP-CONST kc 0
            ELSE
                MOVE 1 TO done-d
            END-IF
        WHEN N-EXIT
            IF n-a(me) = 0
                CALL "emit" USING OP-EXIT 0 0
            ELSE
                CALL "cg_expr" USING n-a(me) mode-v
                CALL "emit" USING OP-EXIT 1 0
            END-IF
            MOVE T-NULL TO t
            PERFORM PUSH-ATOM
        WHEN N-CAST
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-CAST n-v(me) 0
        WHEN N-SILENCE
            CALL "emit" USING OP-SILENCE 0 0
            CALL "cg_expr" USING n-a(me) md
            IF md = 2 MOVE 1 TO done-d END-IF
            CALL "emit" USING OP-UNSILENCE 0 0
        WHEN N-CONST
            PERFORM DO-CONST
        WHEN N-INTERP
            PERFORM DO-INTERP
        WHEN N-MATCH
            PERFORM DO-MATCH
        WHEN N-REF
            CALL "cg_ref" USING n-a(me)
        WHEN S-THROW
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-THROW 0 0
        WHEN N-METHOD
        WHEN N-SCALL
        WHEN N-NEW
            CALL "cg_call" USING me
        WHEN N-INSTANCEOF
            CALL "cg_instanceof" USING me
        WHEN N-CLASSCONST
            PERFORM DO-CLASSCONST
        WHEN N-PROP
            *> isset($a->b->c): the intermediate fetch is quiet too
            IF md = 1 MOVE 1 TO t ELSE MOVE 0 TO t END-IF
            MOVE 1 TO nsj-inch
            CALL "cg_expr" USING n-a(me) t
            IF n-ns(me) = 1
                *> $x?->name: a null object makes the whole access null,
                *> and so does every access after it in the same chain
                CALL "emit" USING OP-JMPNNK 0 0
                MOVE g-ncode TO j1
                MOVE T-NULL TO t
                PERFORM PUSH-ATOM
                CALL "emit" USING OP-JMP 0 0
                IF nsj-n < 256
                    ADD 1 TO nsj-n
                    MOVE g-ncode TO nsj-at(nsj-n)
                END-IF
                COMPUTE c-a(j1) = g-ncode + 1
            END-IF
            CALL "cg_member" USING me
            IF p-mode = 1
                CALL "emit" USING OP-PROPGET 1 0
            ELSE
                CALL "emit" USING OP-PROPGET 0 0
            END-IF
            IF my-inch = 0 AND nsj-n > sv-nsj
                COMPUTE i = sv-nsj + 1
                PERFORM UNTIL i > nsj-n
                    COMPUTE c-a(nsj-at(i)) = g-ncode + 1
                    ADD 1 TO i
                END-PERFORM
                MOVE sv-nsj TO nsj-n
            END-IF
        WHEN N-SPROP
            CALL "cg_clsop" USING n-a(me) kc
            CALL "cg_member" USING me
            IF p-mode = 1
                CALL "emit" USING OP-SPROPGET kc 1
            ELSE
                CALL "emit" USING OP-SPROPGET kc 0
            END-IF
        WHEN N-CLONE
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-CLONE 0 0
        WHEN N-INCLUDE
            *> include/require: the builtin __include (src/builtins/include.cob)
            *> is called by name with the path; it leaves the result on the stack
            MOVE "__include" TO w-name
            MOVE 9 TO i
            CALL "const_str" USING w-name i kc
            CALL "emit" USING OP-CONST kc 0
            CALL "emit" USING OP-INITDYN 0 0
            MOVE 0 TO mode-v
            CALL "cg_expr" USING n-a(me) mode-v
            CALL "emit" USING OP-SENDVAL 0 0
            CALL "emit" USING OP-DOCALL 0 0
        WHEN N-YIELD
            IF g-compfn = 1
                CALL "rt_fatal_msg" USING 'The "yield" expression can only be used inside a function\'
            END-IF
            IF n-v(me) = 1
                CALL "cg_expr" USING n-a(me) mode-v
                CALL "emit" USING OP-YFSTART 0 0
                CALL "emit" USING OP-YFROM 0 0
            ELSE
                IF n-b(me) NOT = 0
                    CALL "cg_expr" USING n-b(me) mode-v
                    CALL "cg_expr" USING n-a(me) mode-v
                    PERFORM YIELD-REF-CHECK
                    CALL "emit" USING OP-YIELD 1 0
                ELSE
                    CALL "cg_expr" USING n-a(me) mode-v
                    PERFORM YIELD-REF-CHECK
                    CALL "emit" USING OP-YIELD 0 0
                END-IF
            END-IF
        WHEN OTHER
            CALL "emit" USING OP-UNSUPPORTED 8 0
            MOVE T-NULL TO t
            PERFORM PUSH-ATOM
    END-EVALUATE
    IF p-mode = 2 AND done-d = 0
        CALL "emit" USING OP-POP 0 0
    END-IF
    GOBACK.

PUSH-ATOM.
    CALL "cg_atom" USING t kc
    CALL "emit" USING OP-CONST kc 0.

*> a by-reference generator yields a non-variable: a Notice (value is boxed)
YIELD-REF-CHECK.
    IF fn-retref(g-compfn) = 1 AND n-a(me) NOT = 0
        IF n-kind(n-a(me)) NOT = N-VAR AND n-kind(n-a(me)) NOT = N-DIM
            CALL "emit" USING OP-TAKERET 3 0
        END-IF
    END-IF.

DO-VAR.
    IF kn-i(n-v(me)) = 7 AND g-heap(kn-h(n-v(me)):7) = "GLOBALS"
        CALL "emit" USING OP-LOADGLOBALS 0 0
    ELSE
        CALL "cg_slot" USING n-v(me) slot
        IF md = 1
            CALL "emit" USING OP-LOADQ slot 0
        ELSE
            CALL "emit" USING OP-LOAD slot 0
        END-IF
    END-IF.

DO-ARRAY.
    CALL "emit" USING OP-NEWARR 0 0
    MOVE n-a(me) TO item
    PERFORM UNTIL item = 0
        EVALUATE TRUE
            WHEN n-v(item) = 2
                CALL "cg_expr" USING n-b(item) mode-v
                CALL "emit" USING OP-SPREADLIT 0 0
            WHEN n-a(item) NOT = 0
                CALL "cg_expr" USING n-a(item) mode-v
                IF n-v(item) = 1
                    CALL "cg_ref" USING n-b(item)
                ELSE
                    CALL "cg_expr" USING n-b(item) mode-v
                END-IF
                CALL "emit" USING OP-SETLIT 0 0
            WHEN n-b(item) NOT = 0
                IF n-v(item) = 1
                    CALL "cg_ref" USING n-b(item)
                ELSE
                    CALL "cg_expr" USING n-b(item) mode-v
                END-IF
                CALL "emit" USING OP-APPENDLIT 0 0
        END-EVALUATE
        MOVE n-next(item) TO item
    END-PERFORM.

DO-ASSIGNREF.
    MOVE n-a(me) TO sub
    IF n-kind(sub) = N-VAR
        CALL "cg_gcheck" USING sub
        IF n-kind(n-b(me)) = N-CALL OR n-kind(n-b(me)) = N-SCALL OR n-kind(n-b(me)) = N-METHOD OR n-kind(n-b(me)) = N-NEW
            CALL "cg_expr" USING n-b(me) mode-v
            IF n-kind(n-b(me)) = N-CALL OR n-kind(n-b(me)) = N-SCALL OR n-kind(n-b(me)) = N-METHOD
                CALL "emit" USING OP-TAKERET 0 0
            END-IF
        ELSE
            CALL "cg_ref" USING n-b(me)
        END-IF
        CALL "cg_slot" USING n-v(sub) slot
        CALL "emit" USING OP-BINDREF slot 0
    ELSE
        CALL "cg_lval" USING sub n
        CALL "cg_ref" USING n-b(me)
        CALL "emit" USING OP-ASSIGNREFDIM n 0
    END-IF.

DO-COMPOUND.
    MOVE n-a(me) TO sub
    MOVE n-v(me) TO opv
    IF opv = 0
        *> ??=
        CALL "cg_expr" USING sub mode-q
        CALL "emit" USING OP-JMPNNK 0 0
        MOVE g-ncode TO j1
        CALL "cg_assign" USING sub n-b(me) zero-n mode-v
        COMPUTE c-a(j1) = g-ncode + 1
        EXIT PARAGRAPH
    END-IF
    IF n-kind(sub) = N-PROP
        CALL "cg_expr" USING n-a(sub) mode-v
        CALL "cg_member" USING sub
        CALL "emit" USING OP-DUP2 0 0
        CALL "emit" USING OP-PROPGET 0 0
        CALL "cg_expr" USING n-b(me) mode-v
        CALL "emit" USING OP-BIN opv 0
        CALL "emit" USING OP-PROPSET 0 0
        EXIT PARAGRAPH
    END-IF
    IF n-kind(sub) = N-VAR
        CALL "cg_slot" USING n-v(sub) slot
        IF opv = B-CONCAT
            CALL "cg_expr" USING n-b(me) mode-v
            IF md = 2
                CALL "emit" USING OP-CONCATL slot 1
                MOVE 1 TO done-d
            ELSE
                CALL "emit" USING OP-CONCATL slot 0
            END-IF
        ELSE
            CALL "emit" USING OP-LOAD slot 0
            CALL "cg_expr" USING n-b(me) mode-v
            CALL "emit" USING OP-BIN opv 0
            IF md = 2
                CALL "emit" USING OP-STOREP slot 0
                MOVE 1 TO done-d
            ELSE
                CALL "emit" USING OP-STORE slot 0
            END-IF
        END-IF
    ELSE
        CALL "cg_lval" USING sub n
        CALL "cg_expr" USING n-b(me) mode-v
        CALL "emit" USING OP-OPDIM n opv
    END-IF.

*> k: 0 ++x, 1 --x, 2 x++, 3 x--
DO-INCDEC.
    MOVE n-a(me) TO sub
    IF n-kind(sub) = N-VAR
        CALL "cg_slot" USING n-v(sub) slot
        IF md = 2
            ADD 4 TO k
            MOVE 1 TO done-d
        END-IF
        CALL "emit" USING OP-INCDEC slot k
    ELSE
        IF n-kind(sub) = N-PROP
            CALL "cg_expr" USING n-a(sub) mode-v
            CALL "cg_member" USING sub
            IF md = 2
                ADD 4 TO k
                MOVE 1 TO done-d
            END-IF
            CALL "emit" USING OP-INCDECPROP k 0
        ELSE
            CALL "cg_lval" USING sub n
            CALL "emit" USING OP-INCDECDIM n k
        END-IF
    END-IF.

DO-CLASSCONST.
    IF n-b(me) NOT = 0
        PERFORM DO-CLASSCONST-DYN
    ELSE
        PERFORM DO-CLASSCONST-NAMED
    END-IF.

*> C::{expr}: the class operand is pushed first when it is an expression, then
*> the name on top; OP-CLSCONSTD pops the name and then the class operand
DO-CLASSCONST-DYN.
    MOVE n-a(me) TO sub
    CALL "cg_clsop" USING sub k
    MOVE 0 TO t
    CALL "cg_expr" USING n-b(me) t
    CALL "emit" USING OP-CLSCONSTD k 0.

DO-CLASSCONST-NAMED.
    MOVE n-v(me) TO kc
    MOVE 0 TO j1 l
    MOVE n-a(me) TO sub
    IF kn-i(kc) = 5
        IF FUNCTION UPPER-CASE(g-heap(kn-h(kc):5)) = "CLASS"
            MOVE 1 TO j1
        END-IF
    END-IF
    IF j1 = 0
        CALL "cg_clsop" USING sub k
        CALL "emit" USING OP-CLSCONST k kc
    ELSE
        CALL "cg_clsop" USING sub k
        IF k > 0
            *> Name::class is just the name, declared or not
            CALL "emit" USING OP-CONST k 0
        ELSE
            CALL "emit" USING OP-CLSNAME k 0
        END-IF
    END-IF.

DO-CONST.
    MOVE n-v(me) TO kc
    MOVE SPACES TO tname
    MOVE kn-i(kc) TO l
    IF l > 64 MOVE 64 TO l END-IF
    MOVE g-heap(kn-h(kc):l) TO tname(1:l)
    EVALUATE FUNCTION UPPER-CASE(tname)
        WHEN "__LINE__"
            MOVE n-line(me) TO t
            CALL "cg_int" USING t kc
            CALL "emit" USING OP-CONST kc 0
        WHEN "__FILE__"
            CALL "const_str" USING g-filepath g-filelen kc
            CALL "emit" USING OP-CONST kc 0
        WHEN "__COMPILER_HALT_OFFSET__"
            IF g-hc-set = 1
                MOVE g-hc-off TO t
                CALL "cg_int" USING t kc
                CALL "emit" USING OP-CONST kc 0
            ELSE
                CALL "emit" USING OP-CONSTFETCH n-v(me) 0
            END-IF
        WHEN "__DIR__"
            MOVE g-filelen TO i
            PERFORM UNTIL i <= 1 OR g-filepath(i:1) = "/"
                SUBTRACT 1 FROM i
            END-PERFORM
            IF i > 1 SUBTRACT 1 FROM i END-IF
            CALL "const_str" USING g-filepath i kc
            CALL "emit" USING OP-CONST kc 0
        WHEN "__CLASS__"
            MOVE 0 TO l i
            IF g-compfn NOT = 1
                MOVE fn-cls(g-compfn) TO i
            END-IF
            IF i = 0
                IF g-curcls NOT = 0 MOVE g-curcls TO i END-IF
            END-IF
            IF i > 0 AND uc-kind(i) = CK-TRAIT
                MOVE CO-SELF TO k
                CALL "emit" USING OP-CLSNAME k 0
            ELSE
                IF i > 0 AND uc-fnlen(i) > 0
                    MOVE uc-fnlen(i) TO l
                    CALL "const_str" USING uc-fname(i) l kc
                ELSE
                    IF i > 0
                        MOVE uc-nlen(i) TO l
                        CALL "const_str" USING uc-name(i) l kc
                    ELSE
                        CALL "const_str" USING tname l kc
                    END-IF
                END-IF
                CALL "emit" USING OP-CONST kc 0
            END-IF
        WHEN "__TRAIT__"
            MOVE 0 TO l i
            IF g-compfn NOT = 1 MOVE fn-cls(g-compfn) TO i END-IF
            IF i > 0 AND uc-kind(i) = CK-TRAIT
                MOVE uc-nlen(i) TO l
                CALL "const_str" USING uc-name(i) l kc
            ELSE
                CALL "const_str" USING tname l kc
            END-IF
            CALL "emit" USING OP-CONST kc 0
        WHEN "__NAMESPACE__"
            *> namespace statements are skipped and names keep only their
            *> last segment, so the current namespace is always the global one
            MOVE 0 TO l
            CALL "const_str" USING tname l kc
            CALL "emit" USING OP-CONST kc 0
        WHEN "__METHOD__"
            MOVE 0 TO i
            IF g-compfn NOT = 1 MOVE fn-cls(g-compfn) TO i END-IF
            IF i > 0 AND fn-flags(g-compfn) = 8
                MOVE SPACES TO w-name
                STRING uc-name(i)(1:uc-nlen(i)) "::" DELIMITED BY SIZE
                    fn-orig(g-compfn) DELIMITED BY SPACE INTO w-name
                MOVE 0 TO l
                INSPECT w-name TALLYING l FOR CHARACTERS BEFORE INITIAL SPACE
                CALL "const_str" USING w-name l kc
            ELSE
                MOVE 0 TO l
                IF g-compfn NOT = 1
                    INSPECT FUNCTION REVERSE(fn-orig(g-compfn)) TALLYING l FOR LEADING SPACES
                    COMPUTE l = 64 - l
                END-IF
                CALL "const_str" USING fn-orig(g-compfn) l kc
            END-IF
            CALL "emit" USING OP-CONST kc 0
        WHEN "__FUNCTION__"
            MOVE 0 TO l
            IF g-compfn NOT = 1
                INSPECT FUNCTION REVERSE(fn-orig(g-compfn)) TALLYING l FOR LEADING SPACES
                COMPUTE l = 64 - l
            END-IF
            CALL "const_str" USING fn-orig(g-compfn) l kc
            CALL "emit" USING OP-CONST kc 0
        WHEN OTHER
            IF n-d(me) NOT = 0
                CALL "emit" USING OP-CONSTFETCH n-d(me) 0
            ELSE
                CALL "emit" USING OP-CONSTFETCH n-v(me) 0
            END-IF
    END-EVALUATE.

DO-INTERP.
    MOVE n-a(me) TO item
    MOVE 0 TO i
    PERFORM UNTIL item = 0
        CALL "cg_expr" USING item mode-v
        ADD 1 TO i
        IF i = 1
            IF n-kind(item) NOT = N-STR
                MOVE T-STRING TO t
                CALL "emit" USING OP-CAST t 0
            END-IF
        ELSE
            MOVE B-CONCAT TO opv
            CALL "emit" USING OP-BIN opv 0
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM
    IF i = 0
        MOVE 0 TO l
        CALL "const_str" USING tname l kc
        CALL "emit" USING OP-CONST kc 0
    END-IF.

*> match: subject stays on the stack while the arm conditions are tried
DO-MATCH.
    CALL "cg_expr" USING n-a(me) mode-v
    MOVE n-b(me) TO item
    MOVE 0 TO narm dflt
    PERFORM UNTIL item = 0 OR narm >= 127
        ADD 1 TO narm
        MOVE 0 TO arm-jmp(narm)
        IF n-a(item) = 0
            MOVE narm TO dflt
        ELSE
            MOVE n-a(item) TO sub
            PERFORM UNTIL sub = 0
                CALL "cg_expr" USING sub mode-v
                CALL "emit" USING OP-CASEEQ 1 0
                CALL "emit" USING OP-JMPT 0 arm-jmp(narm)
                *> chain the jumps of one arm through their b field
                MOVE g-ncode TO arm-jmp(narm)
                MOVE n-next(sub) TO sub
            END-PERFORM
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM
    CALL "emit" USING OP-JMP 0 0
    MOVE g-ncode TO j2
    IF dflt = 0
        MOVE g-ncode TO j1
        COMPUTE c-a(j2) = g-ncode + 1
        CALL "emit" USING OP-MATCHERR 0 0
    END-IF
    MOVE n-b(me) TO item
    MOVE 0 TO i njmp
    PERFORM UNTIL item = 0 OR i >= narm
        ADD 1 TO i
        COMPUTE k = g-ncode + 1
        IF i = dflt MOVE k TO c-a(j2) END-IF
        MOVE arm-jmp(i) TO n
        PERFORM UNTIL n = 0
            MOVE c-b(n) TO j1
            MOVE k TO c-a(n)
            MOVE j1 TO n
        END-PERFORM
        CALL "emit" USING OP-POP 0 0
        CALL "cg_expr" USING n-b(item) mode-v
        CALL "emit" USING OP-JMP 0 0
        ADD 1 TO njmp
        MOVE g-ncode TO end-jmp(njmp)
        MOVE n-next(item) TO item
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > njmp
        COMPUTE c-a(end-jmp(i)) = g-ncode + 1
    END-PERFORM.

DO-CLOSURE.
    MOVE n-v(me) TO fx
    CALL "emit" USING OP-CLOSURE fx 0
    IF fn-flags(fx) = 4
        *> arrow function: capture every variable its body mentions.
        *> n-b and n-c are the first and last nodes of the body.
        PERFORM VARYING i FROM n-b(me) BY 1 UNTIL i > n-c(me)
            IF n-kind(i) = N-VAR AND NOT (kn-i(n-v(i)) = 4 AND g-heap(kn-h(n-v(i)):4) = "this")
                CALL "cg_slot" USING n-v(i) slot
                CALL "emit" USING OP-LOADQ slot 0
                CALL "emit" USING OP-BINDUSE n-v(i) 0
            END-IF
        END-PERFORM
    ELSE
        MOVE n-a(me) TO item
        PERFORM UNTIL item = 0
            CALL "cg_slot" USING n-a(item) slot
            IF n-v(item) = 1
                CALL "emit" USING OP-LOADREF slot 0
            ELSE
                CALL "emit" USING OP-LOAD slot 0
            END-IF
            CALL "emit" USING OP-BINDUSE n-a(item) 0
            MOVE n-next(item) TO item
        END-PERFORM
    END-IF.
END PROGRAM cg_expr.

*> cg_clsop node a: the class operand of an opcode for the class expression
*> node: the name constant of a plain name, CO-SELF / CO-PARENT / CO-STATIC,
*> or CO-STACK after emitting code that leaves a name or object on the stack
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_clsop IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 mode-v BINARY-LONG VALUE 0.
01 lit-v  BINARY-LONG VALUE 0.
LINKAGE SECTION.
01 p-node BINARY-LONG.
01 p-a    BINARY-LONG.
PROCEDURE DIVISION USING p-node p-a.
    IF n-kind(p-node) = N-CONST
        CALL "cg_clsname" USING n-v(p-node) p-a
    ELSE
        *> a literal (or a sign on a number) can never be a class name:
        *> PHP rejects it at compile time
        MOVE 0 TO lit-v
        EVALUATE n-kind(p-node)
            WHEN N-INT
            WHEN N-FLOAT
            WHEN N-TRUE
            WHEN N-FALSE
            WHEN N-NULL
            WHEN N-ARRAY
                MOVE 1 TO lit-v
            WHEN N-UN
                IF n-a(p-node) NOT = 0
                    IF n-kind(n-a(p-node)) = N-INT
                       OR n-kind(n-a(p-node)) = N-FLOAT
                        MOVE 1 TO lit-v
                    END-IF
                END-IF
        END-EVALUATE
        IF lit-v = 1
            MOVE n-line(p-node) TO g-line
            CALL "rt_fatal_msg" USING "Illegal class name\"
        END-IF
        CALL "cg_expr" USING p-node mode-v
        MOVE CO-STACK TO p-a
    END-IF
    GOBACK.
END PROGRAM cg_clsop.

*> cg_clsname const a: the operand for a class written as a name
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_clsname.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 w   PIC X(8).
01 l   BINARY-LONG.
01 o   BINARY-LONG.
LINKAGE SECTION.
01 p-kc BINARY-LONG.
01 p-a  BINARY-LONG.
PROCEDURE DIVISION USING p-kc p-a.
    MOVE p-kc TO p-a
    MOVE kn-h(p-kc) TO o
    MOVE kn-i(p-kc) TO l
    IF l > 1 AND g-heap(o:1) = "\"
        ADD 1 TO o
        SUBTRACT 1 FROM l
        CALL "const_str" USING g-heap(o:1) l p-a
    END-IF
    IF l >= 4 AND l <= 6
        MOVE SPACES TO w
        MOVE FUNCTION LOWER-CASE(g-heap(o:l)) TO w(1:l)
        EVALUATE w
            WHEN "self" MOVE CO-SELF TO p-a
            WHEN "parent" MOVE CO-PARENT TO p-a
            WHEN "static" MOVE CO-STATIC TO p-a
        END-EVALUATE
    END-IF
    GOBACK.
END PROGRAM cg_clsname.

*> cg_instanceof node: value instanceof ClassName
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_instanceof IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 me     BINARY-LONG.
01 mode-v BINARY-LONG.
01 rhs    BINARY-LONG.
01 kc     BINARY-LONG.
LINKAGE SECTION.
01 p-node BINARY-LONG.
PROCEDURE DIVISION USING p-node.
    MOVE p-node TO me
    MOVE 0 TO mode-v
    CALL "cg_expr" USING n-a(me) mode-v
    MOVE n-b(me) TO rhs
    IF rhs NOT = 0 AND n-kind(rhs) = N-CONST
        CALL "cg_clsname" USING n-v(rhs) kc
        CALL "emit" USING OP-INSTANCEOF kc 0
    ELSE
        CALL "cg_expr" USING rhs mode-v
        MOVE CO-STACK TO kc
        CALL "emit" USING OP-INSTANCEOF kc 0
    END-IF
    GOBACK.
END PROGRAM cg_instanceof.

*> ---------------------------------------------------------------------------
*> cg_call node: push the result of a function call
IDENTIFICATION DIVISION.
PROGRAM-ID. cg_call IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "bicall.cpy".
01 w-prog  PIC X(72).
01 w-name  PIC X(64).
LOCAL-STORAGE SECTION.
01 me     BINARY-LONG.
01 item   BINARY-LONG.
01 arg    BINARY-LONG.
01 fx     BINARY-LONG.
01 kind-v BINARY-LONG.
01 refmask BINARY-LONG.
01 prefer  BINARY-LONG.
01 dynamic-v BINARY-LONG.
01 i      BINARY-LONG.
01 l      BINARY-LONG.
01 kc     BINARY-LONG.
01 argno  BINARY-LONG.
01 by-ref BINARY-LONG.
01 j1     BINARY-LONG.
01 j2     BINARY-LONG.
01 mbit   BINARY-LONG.
01 sitebase BINARY-LONG.  *> named arguments: first entry of this call's names (0 none)
01 nmcount BINARY-LONG.
01 seqno  BINARY-LONG.
01 nmp    BINARY-LONG.
01 variadic-at BINARY-LONG.
01 mode-v BINARY-LONG.
01 ns-end BINARY-LONG.
01 nsnull BINARY-LONG.
01 rm-text PIC X(300).
01 miss BINARY-LONG.
01 dl BINARY-LONG.
01 dkc BINARY-LONG.
01 rm-ptr  BINARY-LONG.
01 rm-item BINARY-LONG.
01 rm-j    BINARY-LONG.
01 rm-kc   BINARY-LONG.
01 rm-num  PIC Z(4)9.
01 anynamed BINARY-LONG.
01 slot-node BINARY-LONG OCCURS 16.
01 nq      BINARY-LONG.
01 tmp-dim BINARY-LONG.
01 np-p    BINARY-LONG.
01 argpos  BINARY-LONG.
01 maxpos  BINARY-LONG.
01 npos    BINARY-LONG.
01 nk      BINARY-LONG.
01 nm      PIC X(16).
01 pname   PIC X(16).
01 pnl     BINARY-LONG.
01 pdef    PIC X(8).
01 pdl     BINARY-LONG.
01 pok     BINARY-LONG.
01 dkc2    BINARY-LONG.
01 args-head BINARY-LONG.
01 fq-call BINARY-LONG.
LINKAGE SECTION.
01 p-node BINARY-LONG.
PROCEDURE DIVISION USING p-node.
    MOVE p-node TO me
    MOVE 0 TO mode-v refmask dynamic-v variadic-at prefer fx miss ns-end
    MOVE n-b(me) TO args-head
    IF n-kind(me) NOT = N-CALL
        PERFORM OBJECT-CALL
        IF ns-end NOT = 0
            COMPUTE c-a(ns-end) = g-ncode + 1
        END-IF
        GOBACK
    END-IF
    IF n-a(me) NOT = 0
        MOVE 1 TO dynamic-v
        CALL "cg_expr" USING n-a(me) mode-v
        CALL "emit" USING OP-INITDYN 0 0
    ELSE
        MOVE n-v(me) TO kc
        MOVE kn-i(kc) TO l
        IF l > 64 MOVE 64 TO l END-IF
        MOVE SPACES TO w-name
        IF l > 0 MOVE g-heap(kn-h(kc):l) TO w-name(1:l) END-IF
        MOVE 0 TO fx
        MOVE 0 TO fq-call
        IF w-name(1:1) = "\"
            *> \name(): the global function, so no user function of the
            *> flattened namespace is considered
            MOVE 1 TO fq-call
            MOVE w-name(2:63) TO w-name
        END-IF
        IF fq-call = 0
            PERFORM VARYING i FROM 2 BY 1 UNTIL i > g-nfunc
                IF fn-name(i) = w-name
                    MOVE i TO fx
                    EXIT PERFORM
                END-IF
            END-PERFORM
        END-IF
        IF fx NOT = 0
            MOVE fn-refmask(fx) TO refmask
            IF fn-variad(fx) = 1 MOVE fn-nparams(fx) TO variadic-at END-IF
            CALL "emit" USING OP-INITF fx 0
        ELSE
            *> ask the builtin which parameters are by reference
            MOVE SPACES TO w-prog
            STRING "bi_" DELIMITED BY SIZE w-name DELIMITED BY SPACE INTO w-prog
            MOVE 1 TO BI-MODE
            MOVE 0 TO BI-REFMASK BI-ARGC BI-PREFER
            MOVE w-name TO BI-NAME
            MOVE 0 TO miss
            CALL w-prog USING BI-CALL
                ON EXCEPTION MOVE 0 TO BI-REFMASK MOVE 1 TO miss
            END-CALL
            MOVE BI-REFMASK TO refmask
            MOVE BI-PREFER TO prefer
            IF miss = 0
                CALL "emit" USING OP-INITF n-v(me) 1
            ELSE
                *> neither a function nor a builtin yet: an eval may declare it
                *> before the call runs, so look the name up then (as $name() does)
                MOVE FUNCTION LENGTH(FUNCTION TRIM(w-name)) TO dl
                CALL "const_str" USING w-name dl dkc
                CALL "emit" USING OP-CONST dkc 0
                MOVE 1 TO dynamic-v
                CALL "emit" USING OP-INITDYN 0 0
            END-IF
        END-IF
    END-IF
    IF n-c(me) = -1
        CALL "emit" USING OP-MAKECLOS 0 0
        GOBACK
    END-IF
    PERFORM NAMED-SCAN
    IF anynamed = 1 AND fx = 0 AND miss = 0 AND dynamic-v = 0
        *> named arguments of a builtin: bind them to their positions
        PERFORM NAMED-ARGS
        CALL "emit" USING OP-DOCALL 0 0
        GOBACK
    END-IF
    PERFORM SEND-ARGS
    PERFORM EMIT-DOCALL
    GOBACK.

*> $obj->name(args), C::name(args), new C(args): the callee is known only at
*> run time, so arguments are passed as for $f()
OBJECT-CALL.
    MOVE 1 TO dynamic-v
    EVALUATE n-kind(me)
        WHEN N-METHOD
            CALL "cg_expr" USING n-a(me) mode-v
            IF n-ns(me) = 1
                *> $x?->m(args): a null object skips the call and its arguments
                CALL "emit" USING OP-JMPNNK 0 0
                MOVE g-ncode TO j1
                MOVE T-NULL TO nsnull
                CALL "cg_atom" USING nsnull kc
                CALL "emit" USING OP-CONST kc 0
                CALL "emit" USING OP-JMP 0 0
                MOVE g-ncode TO ns-end
                COMPUTE c-a(j1) = g-ncode + 1
            END-IF
            IF n-b(me) NOT = 0
                CALL "cg_expr" USING n-b(me) mode-v
                CALL "emit" USING OP-INITM 0 0
            ELSE
                CALL "emit" USING OP-INITM n-v(me) 0
            END-IF
            MOVE n-c(me) TO args-head
        WHEN N-SCALL
            CALL "cg_clsop" USING n-a(me) kc
            IF n-b(me) NOT = 0
                CALL "cg_expr" USING n-b(me) mode-v
                CALL "emit" USING OP-INITS kc 0
            ELSE
                CALL "emit" USING OP-INITS kc n-v(me)
            END-IF
            MOVE n-c(me) TO args-head
        WHEN OTHER
            IF n-d(me) NOT = 0
                *> an anonymous class, whose index is n-d
                CALL "emit" USING OP-DECLCLASS n-d(me) 0
                COMPUTE kc = -1000 - n-d(me)
            ELSE
                IF n-a(me) NOT = 0
                    CALL "cg_clsop" USING n-a(me) kc
                ELSE
                    CALL "cg_clsname" USING n-v(me) kc
                END-IF
            END-IF
            CALL "emit" USING OP-NEW kc 0
            CALL "emit" USING OP-INITCTOR 0 0
            MOVE n-b(me) TO args-head
    END-EVALUATE
    IF n-kind(me) NOT = N-NEW AND n-d(me) = -1
        CALL "emit" USING OP-MAKECLOS 0 0
        EXIT PARAGRAPH
    END-IF
    PERFORM SEND-ARGS
    PERFORM EMIT-DOCALL
    IF n-kind(me) = N-NEW
        CALL "emit" USING OP-POP 0 0
    END-IF.

*> the arguments in source order; a named argument is sent to its parameter
*> (SEND-NAMED), and the names go to the call's table for vm_bind_named
SEND-ARGS.
    PERFORM NAMED-SCAN
    MOVE 0 TO sitebase nmcount
    IF anynamed = 1
        MOVE args-head TO item
        PERFORM UNTIL item = 0
            ADD 1 TO nmcount
            MOVE n-next(item) TO item
        END-PERFORM
        COMPUTE sitebase = g-nmn + 1
        ADD nmcount TO g-nmn
    END-IF
    MOVE args-head TO item
    MOVE 0 TO argno
    PERFORM UNTIL item = 0
        ADD 1 TO argno
        MOVE item TO arg
        IF n-kind(item) = N-ARG MOVE n-a(item) TO arg END-IF
        IF anynamed = 1
            MOVE 0 TO ng-ent(sitebase + argno - 1)
            IF n-kind(item) = N-ARG
                MOVE n-c(item) TO ng-ent(sitebase + argno - 1)
            END-IF
        END-IF
        IF n-kind(item) = N-ARG AND n-v(item) = 2 AND anynamed = 1
            *> the count of a spread is known at run time only
            CALL "emit" USING OP-UNSUPPORTED 9 0
        END-IF
        IF n-kind(item) = N-ARG AND n-c(item) NOT = 0 AND n-v(item) NOT = 2
            PERFORM SEND-NAMED
        ELSE
            IF n-kind(item) = N-ARG AND n-v(item) = 2
                IF n-kind(arg) = N-VAR AND refmask NOT = 0 AND dynamic-v = 0
                    *> a variable spread into by-reference parameters: pass a
                    *> reference so the elements can be bound (vb >= 1000)
                    CALL "cg_ref" USING arg
                    COMPUTE dkc = 1000 + variadic-at
                    CALL "emit" USING OP-SENDSPREAD argno dkc
                ELSE
                    CALL "cg_expr" USING arg mode-v
                    CALL "emit" USING OP-SENDSPREAD argno 0
                END-IF
            ELSE
                PERFORM SEND-ARG
            END-IF
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM.

NAMED-SCAN.
    MOVE 0 TO anynamed
    MOVE args-head TO item
    PERFORM UNTIL item = 0
        IF n-kind(item) = N-ARG AND n-c(item) NOT = 0
            MOVE 1 TO anynamed
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM.

*> the arguments of a builtin call in parameter order: a named argument goes
*> to the position of its name, a skipped position gets its default value
NAMED-ARGS.
    PERFORM VARYING np-p FROM 1 BY 1 UNTIL np-p > 16
        MOVE 0 TO slot-node(np-p)
    END-PERFORM
    MOVE 0 TO maxpos argpos
    MOVE n-b(me) TO item
    PERFORM UNTIL item = 0
        IF n-kind(item) = N-ARG AND n-c(item) NOT = 0
            MOVE n-c(item) TO nk
            MOVE SPACES TO nm
            MOVE kn-i(nk) TO dkc2
            IF dkc2 > 16 MOVE 16 TO dkc2 END-IF
            IF dkc2 > 0 MOVE g-heap(kn-h(nk):dkc2) TO nm(1:dkc2) END-IF
            MOVE 0 TO npos
            PERFORM VARYING nq FROM 1 BY 1 UNTIL nq > 16 OR npos NOT = 0
                CALL "np_lookup" USING w-name nq pname pnl pdef pdl pok
                IF pok = 0 EXIT PERFORM END-IF
                IF pname = nm MOVE nq TO npos END-IF
            END-PERFORM
            IF npos = 0
                CALL "emit" USING OP-UNSUPPORTED 9 0
            ELSE
                MOVE item TO slot-node(npos)
                IF npos > maxpos MOVE npos TO maxpos END-IF
            END-IF
        ELSE
            ADD 1 TO argpos
            IF argpos > 16
                CALL "emit" USING OP-UNSUPPORTED 9 0
            ELSE
                MOVE item TO slot-node(argpos)
                IF argpos > maxpos MOVE argpos TO maxpos END-IF
            END-IF
        END-IF
        MOVE n-next(item) TO item
    END-PERFORM
    PERFORM VARYING np-p FROM 1 BY 1 UNTIL np-p > maxpos
        MOVE np-p TO argno
        IF slot-node(np-p) NOT = 0
            MOVE slot-node(np-p) TO item
            MOVE item TO arg
            IF n-kind(item) = N-ARG MOVE n-a(item) TO arg END-IF
            PERFORM SEND-ARG
        ELSE
            *> a skipped parameter: its default value
            MOVE np-p TO nq
            CALL "np_lookup" USING w-name nq pname pnl pdef pdl pok
            IF pok = 0 OR pdl = 0
                CALL "emit" USING OP-UNSUPPORTED 9 0
            ELSE
                CALL "const_str" USING pdef pdl dkc2
                CALL "emit" USING OP-CONST dkc2 0
            END-IF
        END-IF
    END-PERFORM.

*> a named argument: sent at the position of its parameter when the callee is
*> known and the name is one of its parameters (by reference is decided there);
*> otherwise by value, and vm_bind_named puts it in place at run time
SEND-NAMED.
    MOVE argno TO seqno
    MOVE 0 TO nmp
    IF fx NOT = 0 AND dynamic-v = 0
        CALL "na_find" USING fx n-c(item) nmp
    END-IF
    IF nmp = 0
        CALL "cg_expr" USING arg mode-v
        CALL "emit" USING OP-SENDVAL 0 0
    ELSE
        MOVE nmp TO argno
        PERFORM SEND-ARG
        MOVE seqno TO argno
    END-IF.

*> the call: argument count and names table (see g-named)
EMIT-DOCALL.
    IF sitebase = 0
        CALL "emit" USING OP-DOCALL 0 0
    ELSE
        CALL "emit" USING OP-DOCALL argno sitebase
    END-IF.

SEND-ARG.
    MOVE 0 TO by-ref
    MOVE argno TO i
    IF variadic-at > 0 AND i > variadic-at MOVE variadic-at TO i END-IF
    IF i <= 31
        COMPUTE mbit = 2 ** (i - 1)
        DIVIDE refmask BY mbit GIVING l
        IF FUNCTION MOD(l, 2) = 1 MOVE 1 TO by-ref END-IF
    END-IF
    IF n-kind(arg) = N-VAR OR n-kind(arg) = N-DIM OR n-kind(arg) = N-VARVAR
            OR ((n-kind(arg) = N-PROP OR n-kind(arg) = N-SPROP)
                AND (dynamic-v = 1 OR by-ref = 1))
        IF by-ref = 1 AND dynamic-v = 0 AND n-kind(arg) = N-DIM
            *> $f()[0] or C[0] passed by reference: a temporary, not a variable
            CALL "tmp_dim_chk" USING arg tmp-dim
            IF tmp-dim = 1
                PERFORM TMP-DIM-ERROR
            END-IF
        END-IF
        IF dynamic-v = 1
            *> by-ref-ness is only known at run time
            CALL "emit" USING OP-CHKREF argno 0
            MOVE g-ncode TO j1
            CALL "cg_ref" USING arg
            CALL "emit" USING OP-SENDREF 0 0
            CALL "emit" USING OP-JMP 0 0
            MOVE g-ncode TO j2
            COMPUTE c-b(j1) = g-ncode + 1
            CALL "cg_expr" USING arg mode-v
            CALL "emit" USING OP-SENDVAL 0 0
            COMPUTE c-a(j2) = g-ncode + 1
        ELSE
            IF by-ref = 1
                CALL "cg_ref" USING arg
                CALL "emit" USING OP-SENDREF 0 0
            ELSE
                CALL "cg_expr" USING arg mode-v
                CALL "emit" USING OP-SENDVAL 0 0
            END-IF
        END-IF
    ELSE
        IF by-ref = 1 AND fx NOT = 0 AND dynamic-v = 0
           AND n-kind(arg) = N-ASSIGNREF AND n-kind(n-a(arg)) = N-VAR
            *> $b =& $a passes the reference that the assignment makes
            CALL "cg_expr" USING arg mode-v
            CALL "emit" USING OP-POP 0 0
            CALL "cg_ref" USING n-a(arg)
            CALL "emit" USING OP-SENDREF 0 0
        ELSE
            IF by-ref = 1 AND dynamic-v = 0
               AND (n-kind(arg) = N-ASSIGN OR n-kind(arg) = N-COMPOUND
                    OR n-kind(arg) = N-INT OR n-kind(arg) = N-FLOAT
                    OR n-kind(arg) = N-STR OR n-kind(arg) = N-TRUE
                    OR n-kind(arg) = N-FALSE OR n-kind(arg) = N-NULL
                    OR n-kind(arg) = N-BIN OR n-kind(arg) = N-UN
                    OR n-kind(arg) = N-ARRAY OR n-kind(arg) = N-INTERP
                    OR n-kind(arg) = N-CONST)
                IF fx NOT = 0
                    PERFORM REF-ERROR
                ELSE
                    PERFORM BI-REF-ERROR
                END-IF
            END-IF
            CALL "cg_expr" USING arg mode-v
            IF by-ref = 1 AND n-kind(arg) = N-CALL AND prefer = 0
                *> a function result passed to a by-reference parameter: notice at run time
                CALL "emit" USING OP-SENDVAL 1 0
            ELSE
                CALL "emit" USING OP-SENDVAL 0 0
            END-IF
        END-IF
    END-IF.

*> a value that is not a variable was sent to a by-reference parameter of a
*> user function: the call throws Error when it runs
TMP-DIM-ERROR.
    MOVE SPACES TO rm-text
    MOVE "Cannot use temporary expression in write context" TO rm-text
    CALL "const_str" USING rm-text 48 rm-kc
    CALL "emit" USING OP-THROWERR rm-kc 0.

REF-ERROR.
    MOVE SPACES TO rm-text
    MOVE 1 TO rm-ptr
    MOVE n-a(fn-node(fx)) TO rm-item
    PERFORM VARYING rm-j FROM 1 BY 1 UNTIL rm-j >= i OR rm-item = 0
        MOVE n-next(rm-item) TO rm-item
    END-PERFORM
    IF rm-item NOT = 0
        MOVE n-a(rm-item) TO rm-kc
        MOVE i TO rm-num
        STRING FUNCTION TRIM(fn-orig(fx)) DELIMITED BY SIZE
            "(): Argument #" DELIMITED BY SIZE
            FUNCTION TRIM(rm-num) DELIMITED BY SIZE
            " ($" DELIMITED BY SIZE
            g-heap(kn-h(rm-kc):kn-i(rm-kc)) DELIMITED BY SIZE
            ") could not be passed by reference" DELIMITED BY SIZE
            INTO rm-text WITH POINTER rm-ptr
        END-STRING
        SUBTRACT 1 FROM rm-ptr GIVING rm-j
        CALL "const_str" USING rm-text rm-j rm-kc
        CALL "emit" USING OP-THROWERR rm-kc 0
    END-IF.

*> the same for a builtin: its parameter name comes from np_lookup, and when
*> the table does not know it the call is compiled as before
BI-REF-ERROR.
    CALL "np_lookup" USING w-name i pname pnl pdef pdl pok
    IF pok NOT = 0 AND pnl > 0
        MOVE SPACES TO rm-text
        MOVE 1 TO rm-ptr
        MOVE i TO rm-num
        STRING FUNCTION TRIM(w-name) DELIMITED BY SIZE
            "(): Argument #" DELIMITED BY SIZE
            FUNCTION TRIM(rm-num) DELIMITED BY SIZE
            " ($" DELIMITED BY SIZE
            pname(1:pnl) DELIMITED BY SIZE
            ") could not be passed by reference" DELIMITED BY SIZE
            INTO rm-text WITH POINTER rm-ptr
        END-STRING
        SUBTRACT 1 FROM rm-ptr GIVING rm-j
        CALL "const_str" USING rm-text rm-j rm-kc
        CALL "emit" USING OP-THROWERR rm-kc 0
    END-IF.
END PROGRAM cg_call.
