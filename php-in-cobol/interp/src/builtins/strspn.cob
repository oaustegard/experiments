>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strspn.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==mk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
01 ok    BINARY-LONG.
01 l     BINARY-DOUBLE SIGNED.
01 st    BINARY-DOUBLE SIGNED.
01 ln    BINARY-DOUBLE SIGNED.
01 avail BINARY-DOUBLE SIGNED.
01 n     BINARY-DOUBLE SIGNED.
01 cnt   BINARY-DOUBLE SIGNED.
01 sp-i  BINARY-DOUBLE SIGNED.
01 sp-j  BINARY-DOUBLE SIGNED.
01 sp-f  BINARY-LONG.
01 sp-ch PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n mk
    MOVE s-i TO l
    MOVE 0 TO st
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n st
    END-IF
    MOVE 0 TO cnt
    IF st < 0
        ADD l TO st
        IF st < 0 MOVE 0 TO st END-IF
    END-IF
    IF st <= l AND mk-i > 0 AND l > 0
        COMPUTE avail = l - st
        MOVE avail TO n
        IF BI-ARGC >= 4
            CALL "bi_arg" USING BI-CALL four-n v
            IF v-t NOT = T-NULL
                CALL "bi_int" USING BI-CALL four-n ln
                IF ln < 0
                    COMPUTE n = avail + ln
                    IF n < 0 MOVE 0 TO n END-IF
                ELSE
                    IF ln < avail MOVE ln TO n END-IF
                END-IF
            END-IF
        END-IF
        MOVE 0 TO sp-f
        PERFORM VARYING sp-i FROM 0 BY 1 UNTIL sp-i >= n OR sp-f = 1
            MOVE g-heap(s-h + st + sp-i:1) TO sp-ch
            MOVE 0 TO sp-f
            PERFORM VARYING sp-j FROM 0 BY 1
                    UNTIL sp-j >= mk-i OR sp-f = 2
                IF g-heap(mk-h + sp-j:1) = sp-ch
                    MOVE 2 TO sp-f
                END-IF
            END-PERFORM
            IF sp-f = 2
                MOVE 0 TO sp-f
                ADD 1 TO cnt
            ELSE
                MOVE 1 TO sp-f
            END-IF
        END-PERFORM
    END-IF
    CALL "bi_ret_int" USING BI-CALL cnt
    GOBACK.
END PROGRAM bi_strspn.
