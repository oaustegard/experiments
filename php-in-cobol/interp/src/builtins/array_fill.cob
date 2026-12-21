>>SOURCE FORMAT IS FREE
*> array_fill(start_index, count, value): array with count entries whose keys
*> run start_index, start_index+1, ... Count must be >= 0.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_fill.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 oh      BINARY-LONG.
01 st      BINARY-LONG.
01 sidx    BINARY-DOUBLE SIGNED.
01 cnt     BINARY-DOUBLE SIGNED.
01 i       BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL three-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL one-n sidx
    CALL "bi_int" USING BI-CALL two-n cnt
    IF cnt < 0
        CALL "rt_throw" USING "ValueError\" "array_fill(): Argument #2 ($count) must be greater than or equal to 0\"
        GOBACK
    END-IF
    CALL "bi_arg" USING BI-CALL three-n v
    CALL "arr_alloc" USING oh
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= cnt
        MOVE T-INT TO kc-t
        MOVE 0 TO kc-h
        COMPUTE kc-i = sidx + i
        CALL "arr_share" USING v
        CALL "arr_set" USING oh kc v
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    GOBACK.
END PROGRAM bi_array_fill.
