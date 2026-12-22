>>SOURCE FORMAT IS FREE
*> mb_strpos(haystack, needle [, offset, encoding])
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mb_strpos.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 2.
01 max-n BINARY-LONG VALUE 4.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 enc-n BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==t==.
01 st BINARY-DOUBLE SIGNED.
01 n  BINARY-DOUBLE SIGNED.
01 o1 BINARY-LONG.
01 i  BINARY-LONG.
01 tl BINARY-LONG.
01 found BINARY-LONG.
01 pre.
   05 pre-t BINARY-LONG.
   05 pre-h BINARY-LONG.
   05 pre-i BINARY-DOUBLE SIGNED.

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n t
    IF BI-ARGC >= 4
        MOVE 4 TO enc-n
        CALL "mb_enc" USING BI-CALL enc-n ok
        IF ok = 0 GOBACK END-IF
    END-IF
    MOVE 0 TO st
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n st
    END-IF
    CALL "mb_len" USING s n
    IF st < 0 ADD n TO st END-IF
    IF st < 0 OR st > n
        CALL "rt_throw" USING "ValueError\" "mb_strpos(): Argument #3 ($offset) must be contained in argument #1 ($haystack)\"
        GOBACK
    END-IF
    CALL "mb_off" USING s st o1
    MOVE t-i TO tl
    MOVE -1 TO found
    PERFORM VARYING i FROM o1 BY 1 UNTIL i + tl > s-i OR found >= 0
        IF tl = 0
            MOVE i TO found
        ELSE
            IF g-heap(s-h + i:tl) = g-heap(t-h:tl)
                MOVE i TO found
            END-IF
        END-IF
    END-PERFORM
    IF found < 0 AND tl = 0 MOVE o1 TO found END-IF
    IF found < 0
        MOVE T-FALSE TO R-T
    ELSE
        MOVE s TO pre
        MOVE found TO pre-i
        CALL "mb_len" USING pre n
        CALL "bi_ret_int" USING BI-CALL n
    END-IF
    GOBACK.
END PROGRAM bi_mb_strpos.
