>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_contains.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nd==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 one-t BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 l     BINARY-LONG.
01 m     BINARY-LONG.
01 found BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n nd
    MOVE s-i TO l
    MOVE nd-i TO m
    MOVE 0 TO found
    IF m = 0
        MOVE 1 TO found
    ELSE
        MOVE 0 TO i
        PERFORM UNTIL i + m > l OR found = 1
            IF g-heap(s-h + i:m) = g-heap(nd-h:m)
                MOVE 1 TO found
            END-IF
            ADD 1 TO i
        END-PERFORM
    END-IF
    IF found = 1
        CALL "bi_ret_bool" USING BI-CALL one-t
    ELSE
        CALL "bi_ret_bool" USING BI-CALL zero-n
    END-IF
    GOBACK.
END PROGRAM bi_str_contains.
