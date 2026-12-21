>>SOURCE FORMAT IS FREE
*> krsort(array &$array, flags = SORT_REGULAR): sorts by key in descending
*> order, keeps the keys, returns true. The work is done by ksort_run (ksort.cob).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_krsort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 fl    BINARY-DOUBLE SIGNED.
01 descz BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO fl
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n fv
        CALL "val_int" USING fv fl
    END-IF
    CALL "ksort_run" USING BI-CALL descz fl
    GOBACK.
END PROGRAM bi_krsort.
