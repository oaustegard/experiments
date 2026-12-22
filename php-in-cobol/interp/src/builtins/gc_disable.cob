>>SOURCE FORMAT IS FREE
*> gc_disable(): turns the cyclic garbage collector off; returns null
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_gc_disable.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 0 TO g-gcon
    GOBACK.
END PROGRAM bi_gc_disable.
