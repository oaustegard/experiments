>>SOURCE FORMAT IS FREE
*> gc_enable(): turns the cyclic garbage collector on; returns null
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_gc_enable.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 1 TO g-gcon
    GOBACK.
END PROGRAM bi_gc_enable.
