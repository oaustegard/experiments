>>SOURCE FORMAT IS FREE
*> mb_strtolower(string [, encoding])
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mb_strtolower.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 enc-n BINARY-LONG.
01 md BINARY-LONG VALUE 2.

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    IF BI-ARGC >= 2
        MOVE 2 TO enc-n
        CALL "mb_enc" USING BI-CALL enc-n ok
        IF ok = 0 GOBACK END-IF
    END-IF
    CALL "mb_case" USING s md BI-RESULT
    GOBACK.
END PROGRAM bi_mb_strtolower.
