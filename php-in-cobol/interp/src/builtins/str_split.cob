>>SOURCE FORMAT IS FREE
*> str_split(string, length = 1): array of consecutive chunks of at most
*> length bytes. An empty string gives an empty array.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_split.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 oh      BINARY-LONG.
01 st      BINARY-LONG.
01 csz     BINARY-DOUBLE SIGNED.
01 sp-o     BINARY-DOUBLE SIGNED.
01 n       BINARY-DOUBLE SIGNED.
01 slen    BINARY-DOUBLE SIGNED.
01 ln      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 1 TO csz
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n csz
    END-IF
    IF csz < 1
        CALL "rt_throw" USING "ValueError\" "str_split(): Argument #2 ($length) must be greater than 0\"
        GOBACK
    END-IF
    CALL "arr_alloc" USING oh
    MOVE s-i TO slen
    MOVE 0 TO sp-o
    PERFORM UNTIL sp-o >= slen
        COMPUTE n = slen - sp-o
        IF n > csz
            MOVE csz TO n
        END-IF
        MOVE n TO ln
        CALL "str_make" USING g-heap(s-h + sp-o:ln) ln cv
        CALL "arr_append" USING oh cv st
        ADD n TO sp-o
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    GOBACK.
END PROGRAM bi_str_split.
