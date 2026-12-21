>>SOURCE FORMAT IS FREE
*> rsort(array &$array, int $flags = SORT_REGULAR): values in descending order,
*> keys renumbered from 0. Returns true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_rsort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 fl    BINARY-DOUBLE SIGNED.
01 keepz BINARY-LONG VALUE 0.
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
    CALL "sort_run" USING BI-CALL keepz descz fl
    GOBACK.
END PROGRAM bi_rsort.
