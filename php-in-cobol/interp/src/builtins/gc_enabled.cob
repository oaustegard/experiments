>>SOURCE FORMAT IS FREE
*> gc_enabled(): whether the cyclic garbage collector is on (bool)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_gc_enabled.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 0 TO flag
    IF g-gcon NOT = 0
        MOVE 1 TO flag
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_gc_enabled.
