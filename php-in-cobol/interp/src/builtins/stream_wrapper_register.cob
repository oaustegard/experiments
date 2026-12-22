>>SOURCE FORMAT IS FREE
*> stream_wrapper_register(scheme, class) and stream_wrapper_unregister(scheme):
*> a scheme (without "://") bound to a user class, in the table g-wrap
*> (copy/state.cpy). fopen on "scheme://..." goes to wrap_open, which makes the
*> object and calls its stream_open; the stream is a user stream (sm-obj).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_stream_wrapper_register.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cn==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 k       BINARY-LONG.
01 hit     BINARY-LONG.
01 n       BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n cn
    MOVE T-FALSE TO R-T
    IF s-i < 1 OR s-i > 32 OR cn-i < 1 OR cn-i > 48
        GOBACK
    END-IF
    MOVE 0 TO hit
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > g-nwrap OR hit = 1
        IF wreg-nlen(k) = s-i
            IF wreg-name(k)(1:s-i) = g-heap(s-h:s-i)
                MOVE 1 TO hit
            END-IF
        END-IF
    END-PERFORM
    IF hit = 1 GOBACK END-IF
    IF g-nwrap >= 16
        CALL "unsupported" USING "more than 16 stream wrappers\"
        GOBACK
    END-IF
    ADD 1 TO g-nwrap
    MOVE g-nwrap TO n
    MOVE s-i TO wreg-nlen(n)
    MOVE SPACES TO wreg-name(n) wreg-cls(n)
    MOVE g-heap(s-h:s-i) TO wreg-name(n)(1:s-i)
    MOVE g-heap(cn-h:cn-i) TO wreg-cls(n)(1:cn-i)
    MOVE T-TRUE TO R-T
    GOBACK.
END PROGRAM bi_stream_wrapper_register.

>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_stream_wrapper_unregister.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 k     BINARY-LONG.
01 hit   BINARY-LONG.
01 n     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE T-FALSE TO R-T
    IF s-i < 1 OR s-i > 32
        GOBACK
    END-IF
    MOVE 0 TO hit n
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > g-nwrap OR hit = 1
        IF wreg-nlen(k) = s-i
            IF wreg-name(k)(1:s-i) = g-heap(s-h:s-i)
                MOVE 1 TO hit
                MOVE k TO n
            END-IF
        END-IF
    END-PERFORM
    IF hit = 0 GOBACK END-IF
    PERFORM VARYING k FROM n BY 1 UNTIL k >= g-nwrap
        MOVE g-wrap(k + 1) TO g-wrap(k)
    END-PERFORM
    SUBTRACT 1 FROM g-nwrap
    MOVE T-TRUE TO R-T
    GOBACK.
END PROGRAM bi_stream_wrapper_unregister.

>>SOURCE FORMAT IS FREE
*> wrap_open(path, mode, result, flag): fopen of "scheme://..." when scheme is
*> a registered user wrapper. flag 1 then, and result is the stream resource or
*> false. Makes the object and calls its stream_open(path, mode, 0, null).
IDENTIFICATION DIVISION.
PROGRAM-ID. wrap_open IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 four-n BINARY-LONG VALUE 4.
01 five-n BINARY-LONG VALUE 5.
LOCAL-STORAGE SECTION.
01 i     BINARY-LONG.
01 k     BINARY-LONG.
01 kk    BINARY-LONG.
01 fnd   BINARY-LONG.
01 sl    BINARY-LONG.
01 cn    PIC X(48).
01 nm    PIC X(48).
01 cls   BINARY-LONG.
01 mm    BINARY-LONG.
01 uobj  BINARY-LONG.
01 sid   BINARY-LONG.
01 uargs.
   05 ua OCCURS 4 TIMES.
      10 ua-t BINARY-LONG.
      10 ua-h BINARY-LONG.
      10 ua-i BINARY-DOUBLE SIGNED.
01 ures.
   05 ur-t BINARY-LONG.
   05 ur-h BINARY-LONG.
   05 ur-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==lp==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lr==.
01 l-flag BINARY-LONG.
PROCEDURE DIVISION USING lp lm lr l-flag.
    MOVE 0 TO l-flag
    MOVE T-FALSE TO lr-t
    MOVE 0 TO lr-h lr-i
    MOVE 0 TO fnd sl
    IF lp-i < 3 GOBACK END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > lp-i - 2 OR fnd = 1
        IF g-heap(lp-h + i - 1:3) = "://"
            MOVE 1 TO fnd
            COMPUTE sl = i - 1
        END-IF
    END-PERFORM
    IF fnd = 0 OR sl < 1 GOBACK END-IF
    MOVE 0 TO kk
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > g-nwrap OR kk > 0
        IF wreg-nlen(k) = sl
            IF g-heap(lp-h:sl) = wreg-name(k)(1:sl)
                MOVE k TO kk
            END-IF
        END-IF
    END-PERFORM
    IF kk = 0 GOBACK END-IF
    MOVE 1 TO l-flag
    MOVE SPACES TO cn
    MOVE wreg-cls(kk) TO cn
    CALL "cls_find" USING cn cls
    IF cls = 0 GOBACK END-IF
    CALL "obj_new" USING cls uobj
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE SPACES TO nm
    MOVE "stream_open" TO nm
    CALL "cls_meth48" USING cls nm mm
    IF mm = 0 GOBACK END-IF
    MOVE lp-t TO ua-t(1)
    MOVE lp-h TO ua-h(1)
    MOVE lp-i TO ua-i(1)
    MOVE lm-t TO ua-t(2)
    MOVE lm-h TO ua-h(2)
    MOVE lm-i TO ua-i(2)
    MOVE T-INT TO ua-t(3)
    MOVE 0 TO ua-h(3) ua-i(3)
    MOVE T-NULL TO ua-t(4)
    MOVE 0 TO ua-h(4) ua-i(4)
    CALL "vm_callm" USING uobj mm four-n uargs five-n ures
    IF g-halt NOT = 0 GOBACK END-IF
    IF ur-t NOT = T-TRUE GOBACK END-IF
    IF g-nstm >= 256
        CALL "unsupported" USING "more than 256 open streams\"
        GOBACK
    END-IF
    ADD 1 TO g-nstm
    MOVE g-nstm TO sid
    MOVE 0 TO sm-h(sid) sm-len(sid) sm-pos(sid) sm-eof(sid)
    MOVE 0 TO sm-dir(sid) sm-write(sid) sm-ph(sid) sm-plen(sid)
    MOVE 1 TO sm-open(sid)
    MOVE uobj TO sm-obj(sid)
    MOVE T-RES TO lr-t
    COMPUTE lr-h = sid + 4
    MOVE 0 TO lr-i
    GOBACK.
END PROGRAM wrap_open.
