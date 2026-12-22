>>SOURCE FORMAT IS FREE
*> eval support: the parser and compiler entry points that eval (see
*> builtins/eval.cob) runs on code that is not the main script. Unlike
*> parse_run and compile_run they do not reset the function table.

*> eval_parse out-root: parse the tokens at g-pos.. into an S-BLOCK node
IDENTIFICATION DIVISION.
PROGRAM-ID. eval_parse IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "tk.cpy".
01 head BINARY-LONG.
01 tail BINARY-LONG.
01 st   BINARY-LONG.
LINKAGE SECTION.
01 out-root BINARY-LONG.
PROCEDURE DIVISION USING out-root.
    MOVE 1 TO g-pos
    PERFORM TK-LOAD
    MOVE S-BLOCK TO new-kind
    PERFORM NEW-NODE
    MOVE new-idx TO out-root
    MOVE 0 TO head tail
    PERFORM UNTIL cur-type = TK-EOF OR g-halt NOT = 0
        CALL "ps_stmt" USING st
        IF st NOT = 0
            IF head = 0 MOVE st TO head ELSE MOVE st TO n-next(tail) END-IF
            MOVE st TO tail
        END-IF
        PERFORM TK-LOAD
    END-PERFORM
    MOVE head TO n-a(out-root)
    GOBACK.
COPY "tkp.cpy".
END PROGRAM eval_parse.

*> eval_compile root first: compile the statements of an eval'd string into the
*> function that is running the eval call (its frame is g-fp), then the bodies
*> of the functions the string declares: numbers first .. g-nfunc
IDENTIFICATION DIVISION.
PROGRAM-ID. eval_compile IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 st BINARY-LONG.
01 f  BINARY-LONG.
LINKAGE SECTION.
01 p-root  BINARY-LONG.
01 p-first BINARY-LONG.
PROCEDURE DIVISION USING p-root p-first.
    MOVE fr-func(g-fp) TO g-compfn
    CALL "web_eval_bind"
    MOVE n-a(p-root) TO st
    IF st NOT = 0
        CALL "cg_stmts" USING st
    END-IF
    MOVE 0 TO g-lineref
    CALL "emit" USING OP-RETNULL 0 0
    PERFORM VARYING f FROM p-first BY 1 UNTIL f > g-nfunc OR g-halt NOT = 0
        MOVE f TO g-compfn
        COMPUTE fn-vars(f) = g-nvn + 1
        MOVE 0 TO fn-nlocals(f)
        COMPUTE fn-entry(f) = g-ncode + 1
        CALL "cg_func" USING f
    END-PERFORM
    GOBACK.
END PROGRAM eval_compile.

*> eval_reloc f: while eval compiles, a new local of function f must join
*> f's names. Its names are contiguous in g-vn only if f was the last one
*> compiled, so copy them to the end of the table first.
IDENTIFICATION DIVISION.
PROGRAM-ID. eval_reloc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i     BINARY-LONG.
01 oldb  BINARY-LONG.
01 v     BINARY-LONG.
LINKAGE SECTION.
01 p-f   BINARY-LONG.
PROCEDURE DIVISION USING p-f.
    IF g-evalc = 0 GOBACK END-IF
    IF fn-vars(p-f) + fn-nlocals(p-f) - 1 = g-nvn GOBACK END-IF
    IF g-nvn + fn-nlocals(p-f) >= 99998 GOBACK END-IF
    MOVE fn-vars(p-f) TO oldb
    COMPUTE fn-vars(p-f) = g-nvn + 1
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > fn-nlocals(p-f)
        COMPUTE v = oldb + i - 1
        ADD 1 TO g-nvn
        MOVE vn-off(v) TO vn-off(g-nvn)
        MOVE vn-len(v) TO vn-len(g-nvn)
        MOVE vn-tc(v) TO vn-tc(g-nvn)
    END-PERFORM
    GOBACK.
END PROGRAM eval_reloc.
