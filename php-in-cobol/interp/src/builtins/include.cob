>>SOURCE FORMAT IS FREE
*> __include(path): what include, include_once, require and require_once
*> compile to. The file is read, lexed, parsed and compiled like eval's code
*> (no "<?php " prefix: the file starts in HTML mode), into the caller's
*> function, and run on a pseudo frame that shares the caller's locals (see
*> bi_eval). __FILE__ and __DIR__ name the included file while it compiles.
*> The result is the value of a return in the file, else null (PHP: 1).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi___include IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n     BINARY-LONG VALUE 1.
01 ok        BINARY-LONG.
01 hoff      BINARY-LONG.
01 hlen      BINARY-LONG.
01 fok       BINARY-LONG.
01 root      BINARY-LONG.
01 caller    BINARY-LONG.
01 pushed    BINARY-LONG.
01 f         BINARY-LONG.
01 ent0      BINARY-LONG.
01 first-new BINARY-LONG.
01 sv-srclen BINARY-LONG.
01 sv-ntok   BINARY-LONG.
01 sv-nnode  BINARY-LONG.
01 sv-nfunc  BINARY-LONG.
01 sv-pc     BINARY-LONG.
01 sv-line   BINARY-LONG.
01 sv-sp     BINARY-LONG.
01 sv-vmd    BINARY-LONG.
01 sv-hcset  BINARY-LONG.
01 sv-hcoff  BINARY-LONG.
01 sv-flen   BINARY-LONG.
01 sv-fpath  PIC X(1024).
01 rfr       BINARY-LONG.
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
    MOVE 0 TO hlen fok
    CALL "file_slurp" USING s hoff hlen fok
    IF fok = 0
        CALL "rt_warn" USING "include(): Failed opening the file for inclusion\"
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    IF hlen > 4000000
        CALL "unsupported" USING "include of a file over 4000000 bytes\"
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
    MOVE g-hc-set TO sv-hcset
    MOVE g-hc-off TO sv-hcoff
    MOVE g-filelen TO sv-flen
    MOVE g-filepath TO sv-fpath
    MOVE g-fp TO caller
    *> the included file's tokens and source replace the running code's
    MOVE 0 TO g-ntok g-hc-set g-hc-off
    MOVE 1 TO g-pos
    IF hlen > 0
        MOVE g-heap(hoff:hlen) TO g-src(1:hlen)
    END-IF
    MOVE hlen TO g-srclen
    MOVE SPACES TO g-filepath
    IF s-i > 0 AND s-i <= 1024
        MOVE g-heap(s-h:s-i) TO g-filepath(1:s-i)
        MOVE s-i TO g-filelen
    END-IF
    CALL "lex_run"
    MOVE 0 TO root
    IF g-halt = 0
        CALL "eval_parse" USING root
    END-IF
    IF g-halt = 0
        MOVE fr-func(caller) TO f
        COMPUTE ent0 = g-ncode + 1
        COMPUTE first-new = sv-nfunc + 1
        MOVE 1 TO g-evalc
        CALL "eval_compile" USING root first-new
        MOVE 0 TO g-evalc
        PERFORM GROW-FRAME
    END-IF
    MOVE sv-flen TO g-filelen
    MOVE sv-fpath TO g-filepath
    IF g-halt = 0
        PERFORM RUN-INCLUDE
    END-IF
    MOVE sv-srclen TO g-srclen
    MOVE sv-ntok TO g-ntok
    MOVE sv-nnode TO g-nnode
    MOVE sv-hcset TO g-hc-set
    MOVE sv-hcoff TO g-hc-off
    MOVE caller TO g-fp
    MOVE sv-pc TO g-pc
    MOVE sv-line TO g-line
    MOVE sv-sp TO g-sp
    MOVE sv-vmd TO g-vmdepth
    GOBACK.

*> the included code may have made new locals: the caller's frame gets room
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
            IF cl-base(i) >= lo-cell ADD k TO cl-base(i) END-IF
        END-PERFORM
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-nhnd
            IF hn-sp(i) >= lo-cell ADD k TO hn-sp(i) END-IF
        END-PERFORM
        ADD k TO g-sp BI-BASE sv-sp
        MOVE fn-nlocals(f) TO fr-nl(rfr)
    END-IF.

*> push the pseudo frame and run the compiled code on it
RUN-INCLUDE.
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
    MOVE ent0 TO g-pc
    ADD 1 TO g-vmdepth
    CALL "vm_run"
    SUBTRACT 1 FROM g-vmdepth
    MOVE fr-dyn(pushed) TO fr-dyn(caller)
    IF g-halt = 0
        MOVE g-stk(g-sp) TO BI-RESULT
    END-IF.
END PROGRAM bi___include.
