>>SOURCE FORMAT IS FREE
*> gc_collect_cycles(): runs the cycle collector; returns the number of collected
*> cycles. Objects and arrays are never freed here, so nothing is ever collected: 0.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_gc_collect_cycles.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
01 zero-val BINARY-DOUBLE SIGNED VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_ret_int" USING BI-CALL zero-val
    GOBACK.
END PROGRAM bi_gc_collect_cycles.
