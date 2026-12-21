>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_stristr.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nd==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fl==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 flag  BINARY-LONG.
01 l     BINARY-LONG.
01 m     BINARY-LONG.
01 i     BINARY-LONG.
01 k     BINARY-LONG.
01 found BINARY-LONG.
01 hc    PIC X.
01 nc    PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n nd
    MOVE 0 TO flag
    IF BI-ARGC = 3
        CALL "bi_arg" USING BI-CALL three-n fl
        CALL "val_bool" USING fl flag
    END-IF
    MOVE s-i TO l
    MOVE nd-i TO m
    MOVE 0 TO found
    MOVE 0 TO i
    *> case-insensitive search: compare lowercased bytes
    PERFORM UNTIL found = 1 OR i + m > l
        MOVE 0 TO k
        PERFORM UNTIL k >= m
            MOVE FUNCTION LOWER-CASE(g-heap(s-h + i + k:1)) TO hc
            MOVE FUNCTION LOWER-CASE(g-heap(nd-h + k:1)) TO nc
            IF hc NOT = nc
                EXIT PERFORM
            END-IF
            ADD 1 TO k
        END-PERFORM
        IF k >= m
            MOVE 1 TO found
        ELSE
            ADD 1 TO i
        END-IF
    END-PERFORM
    IF found = 0
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    MOVE T-STRING TO R-T
    IF flag = 1
        *> before_needle: the part of the haystack ahead of the match
        MOVE s-h TO R-H
        MOVE i TO R-I
    ELSE
        COMPUTE R-H = s-h + i
        COMPUTE R-I = l - i
    END-IF
    GOBACK.
END PROGRAM bi_stristr.
