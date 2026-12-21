>>SOURCE FORMAT IS FREE
*> natcasesort(array &$array): natural order, case insensitive, keys kept. Returns true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_natcasesort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 fl    BINARY-DOUBLE SIGNED VALUE 14.
01 keepz BINARY-LONG VALUE 1.
01 descz BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "sort_run" USING BI-CALL keepz descz fl
    GOBACK.
END PROGRAM bi_natcasesort.
