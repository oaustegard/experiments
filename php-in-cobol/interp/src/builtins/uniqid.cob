>>SOURCE FORMAT IS FREE
*> uniqid([prefix, more_entropy])
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_uniqid.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 0.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 ts    BINARY-DOUBLE SIGNED.
01 nsec  BINARY-DOUBLE SIGNED.
01 usec  BINARY-DOUBLE SIGNED.
01 more-f BINARY-LONG.
01 o     BINARY-LONG.
01 v     BINARY-DOUBLE SIGNED.
01 n     BINARY-LONG.
01 i     BINARY-LONG.
01 q     BINARY-DOUBLE SIGNED.
01 r     BINARY-LONG.
01 hexd  PIC X(16) VALUE "0123456789abcdef".
01 u     BINARY-LONG UNSIGNED.
01 frac  PIC 9.9(8).

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    MOVE T-NULL TO s-t
    MOVE 0 TO s-i more-f
    IF BI-ARGC >= 1
        CALL "bi_str" USING BI-CALL one-n s
    END-IF
    IF BI-ARGC = 2
        CALL "bi_arg" USING BI-CALL two-n a
        CALL "val_bool" USING a more-f
    END-IF
    CALL "clock_now" USING ts nsec
    COMPUTE usec = nsec / 1000
    MOVE g-htop TO o
    IF s-i > 0
        MOVE g-heap(s-h:s-i) TO g-heap(g-htop:s-i)
        ADD s-i TO g-htop
    END-IF
    MOVE ts TO v
    MOVE 8 TO n
    PERFORM PUT-HEX
    MOVE usec TO v
    MOVE 5 TO n
    PERFORM PUT-HEX
    IF more-f = 1
        CALL "rnd_bytes4" USING u
        COMPUTE frac = u * 10 / 4294967296
        MOVE frac TO g-heap(g-htop:10)
        ADD 10 TO g-htop
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

PUT-HEX.
    PERFORM VARYING i FROM n BY -1 UNTIL i < 1
        DIVIDE v BY 16 GIVING q REMAINDER r
        MOVE hexd(r + 1:1) TO g-heap(g-htop + i - 1:1)
        MOVE q TO v
    END-PERFORM
    ADD n TO g-htop.
END PROGRAM bi_uniqid.
