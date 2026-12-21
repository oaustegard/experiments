>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_decbin.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 n     BINARY-DOUBLE SIGNED.
01 w     PIC 9(20).
01 bt   BINARY-LONG.
01 k     BINARY-LONG.
01 nd    BINARY-LONG.
01 buf   PIC X(64).
01 o     BINARY-LONG.
01 i     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL one-n n
    *> PHP treats the argument as unsigned 64-bit
    IF n < 0
        COMPUTE w = n + 18446744073709551616
    ELSE
        MOVE n TO w
    END-IF
    MOVE 0 TO nd
    MOVE SPACES TO buf
    PERFORM UNTIL w = 0
        COMPUTE bt = FUNCTION MOD(w, 2)
        COMPUTE w = w / 2
        ADD 1 TO nd
        IF bt = 1
            MOVE "1" TO buf(64 - nd + 1:1)
        ELSE
            MOVE "0" TO buf(64 - nd + 1:1)
        END-IF
    END-PERFORM
    IF nd = 0
        MOVE 1 TO nd
        MOVE "0" TO buf(64:1)
    END-IF
    MOVE g-htop TO o
    PERFORM VARYING i FROM 0 UNTIL i >= nd
        COMPUTE k = 64 - nd + 1 + i
        MOVE buf(k:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE nd TO R-I
    GOBACK.
END PROGRAM bi_decbin.
