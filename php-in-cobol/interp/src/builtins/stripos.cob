>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_stripos.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nd==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 st    BINARY-DOUBLE SIGNED.
01 i     BINARY-LONG.
01 k     BINARY-LONG.
01 l     BINARY-LONG.
01 m     BINARY-LONG.
01 hs    BINARY-DOUBLE SIGNED.
01 hn    BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n nd
    MOVE 0 TO st
    IF BI-ARGC = 3 CALL "bi_int" USING BI-CALL three-n st END-IF
    MOVE s-i TO l
    MOVE nd-i TO m
    IF st < 0 ADD l TO st END-IF
    IF st < 0 OR st > l
        CALL "rt_throw" USING "ValueError\"
            "stripos(): Argument #3 ($offset) must be contained in argument #1 ($haystack)\"
        GOBACK
    END-IF
    *> lowercase copies of both strings, appended to the heap
    MOVE g-htop TO hs
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= l
        MOVE FUNCTION LOWER-CASE(g-heap(s-h + k:1)) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE g-htop TO hn
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= m
        MOVE FUNCTION LOWER-CASE(g-heap(nd-h + k:1)) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE st TO i
    PERFORM UNTIL i + m > l
        IF m = 0
            CALL "bi_ret_len" USING BI-CALL i
            GOBACK
        END-IF
        IF g-heap(hs + i:m) = g-heap(hn:m)
            CALL "bi_ret_len" USING BI-CALL i
            GOBACK
        END-IF
        ADD 1 TO i
    END-PERFORM
    CALL "bi_ret_bool" USING BI-CALL zero-n
    GOBACK.
END PROGRAM bi_stripos.
