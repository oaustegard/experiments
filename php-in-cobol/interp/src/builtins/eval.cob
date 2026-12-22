>>SOURCE FORMAT IS FREE
*> eval(code): run PHP code in the scope of the calling function.
*> The code is lexed and parsed like a script (after "<?php "), compiled
*> into the caller's function, and run on a pseudo frame that shares the
*> caller's locals (fr-base). The pseudo frame has fr-flags 2: its RET
*> leaves the value on the stack and returns here (see L-RET in vm.cob).
*> A `return` in the code returns from eval.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_eval IS RECURSIVE.
*> recursive: eval code may call eval again, which re-enters this program
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n     BINARY-LONG VALUE 1.
01 ok        BINARY-LONG.
01 l         BINARY-LONG.
01 root      BINARY-LONG.
01 caller    BINARY-LONG.
01 pushed    BINARY-LONG.
01 f         BINARY-LONG.
01 ent0     BINARY-LONG.
01 first-new BINARY-LONG.
01 sv-srclen BINARY-LONG.
01 sv-ntok   BINARY-LONG.
01 sv-nnode  BINARY-LONG.
01 sv-nfunc  BINARY-LONG.
01 sv-pc     BINARY-LONG.
01 sv-line   BINARY-LONG.
01 sv-sp     BINARY-LONG.
01 sv-vmd    BINARY-LONG.
01 sv-base   BINARY-LONG.
01 msg       PIC X(256).
01 rfr        BINARY-LONG.
01 k         BINARY-LONG.
01 lo-cell   BINARY-LONG.
01 i         BINARY-LONG.
01 j         BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    IF l > 4000000
        MOVE "eval of a string over 4000000 bytes\" TO msg
        CALL "unsupported" USING msg
        GOBACK
    END-IF
    MOVE g-srclen TO sv-srclen
    MOVE g-ntok TO sv-ntok
    MOVE g-nnode TO sv-nnode
    MOVE g-nfunc TO sv-nfunc
    MOVE g-pc TO sv-pc
    MOVE g-line TO sv-line
    MOVE g-sp TO sv-sp
    MOVE g-vmdepth TO sv-vmd
    MOVE g-fp TO caller
    *> the tokens and the source buffer hold only the code being run
    MOVE 0 TO g-ntok
    MOVE 1 TO g-pos
    MOVE "<?php " TO g-src(1:6)
    IF l > 0
        MOVE g-heap(s-h:l) TO g-src(7:l)
    END-IF
    COMPUTE g-srclen = l + 6
    *> a syntax error in the code throws ParseError (see err_parse_msg)
    MOVE 1 TO g-evalp
    CALL "lex_run"
    MOVE 0 TO root
    IF g-halt = 0
        CALL "eval_parse" USING root
    END-IF
    MOVE 0 TO g-evalp
    IF g-halt = 0
        MOVE fr-func(caller) TO f
        COMPUTE ent0 = g-ncode + 1
        COMPUTE first-new = sv-nfunc + 1
        MOVE 1 TO g-evalc
        CALL "eval_compile" USING root first-new
        MOVE 0 TO g-evalc
        PERFORM GROW-FRAME
    END-IF
    IF g-halt = 0
        PERFORM RUN-EVAL
    END-IF
    *> the eval'd code's token and node tables are not needed any more
    MOVE sv-srclen TO g-srclen
    MOVE sv-ntok TO g-ntok
    MOVE sv-nnode TO g-nnode
    MOVE caller TO g-fp
    MOVE sv-pc TO g-pc
    MOVE sv-line TO g-line
    MOVE sv-sp TO g-sp
    MOVE sv-vmd TO g-vmdepth
    GOBACK.

*> the code may have made new locals: the frame of the caller gets room
*> for them. The operand stack above the locals moves up, with the pending
*> call bases, handler stack pointers and this call's arguments (already
*> copied out) that point into it.
GROW-FRAME.
    MOVE caller TO rfr
    PERFORM UNTIL fr-flags(rfr) NOT = 2
        SUBTRACT 1 FROM rfr
    END-PERFORM
    COMPUTE k = fn-nlocals(f) - fr-nl(rfr)
    IF k > 0
        COMPUTE lo-cell = fr-base(rfr) + fr-nl(rfr)
        PERFORM VARYING i FROM g-sp BY -1 UNTIL i < lo-cell
            COMPUTE j = i + k
            MOVE g-stk(i) TO g-stk(j)
        END-PERFORM
        PERFORM VARYING i FROM lo-cell BY 1 UNTIL i >= lo-cell + k
            MOVE T-UNDEF TO sk-t(i)
            MOVE 0 TO sk-h(i) sk-i(i)
        END-PERFORM
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-ncl
            IF cl-base(i) >= lo-cell AND cl-fp(i) >= rfr ADD k TO cl-base(i) END-IF
        END-PERFORM
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nhnd
            IF hn-sp(i) >= lo-cell AND hn-fp(i) >= rfr ADD k TO hn-sp(i) END-IF
        END-PERFORM
        ADD k TO g-sp BI-BASE sv-sp
        MOVE fn-nlocals(f) TO fr-nl(rfr)
    END-IF.

*> push the pseudo frame and run the compiled code on it
RUN-EVAL.
    COMPUTE pushed = caller + 1
    ADD 1 TO g-fp
    MOVE f TO fr-func(pushed)
    MOVE g-pc TO fr-retpc(pushed)
    MOVE fr-base(caller) TO fr-base(pushed)
    MOVE fr-argc(caller) TO fr-argc(pushed)
    MOVE fr-extra(caller) TO fr-extra(pushed)
    MOVE fr-dyn(caller) TO fr-dyn(pushed)
    MOVE g-line TO fr-line(pushed)
    MOVE 2 TO fr-flags(pushed)
    MOVE fr-closure(caller) TO fr-closure(pushed)
    MOVE fr-this(caller) TO fr-this(pushed)
    MOVE fr-class(caller) TO fr-class(pushed)
    MOVE fr-static(caller) TO fr-static(pushed)
    MOVE 0 TO fr-gen(pushed)
    *> $this is a local of the function: it may be new with this code
    IF fn-this(f) > 0 AND fr-this(caller) NOT = 0
        COMPUTE j = fr-base(caller) + fn-this(f) - 1
        MOVE T-UOBJ TO sk-t(j)
        MOVE fr-this(caller) TO sk-h(j)
        MOVE 0 TO sk-i(j)
    END-IF
    MOVE ent0 TO g-pc
    ADD 1 TO g-vmdepth
    CALL "vm_run"
    SUBTRACT 1 FROM g-vmdepth
    *> a dynamic variable table created inside the eval belongs to the caller
    MOVE fr-dyn(pushed) TO fr-dyn(caller)
    IF g-halt = 0
        MOVE g-stk(g-sp) TO BI-RESULT
    END-IF.
END PROGRAM bi_eval.
