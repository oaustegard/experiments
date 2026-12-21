>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_substr_count.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nd==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 sc-hl   BINARY-DOUBLE SIGNED.
01 sc-nl   BINARY-DOUBLE SIGNED.
01 sc-off  BINARY-DOUBLE SIGNED.
01 sc-len  BINARY-DOUBLE SIGNED.
01 sc-lim  BINARY-DOUBLE SIGNED.
01 sc-i    BINARY-DOUBLE SIGNED.
01 sc-j    BINARY-DOUBLE SIGNED.
01 sc-m    BINARY-LONG.
01 sc-cnt  BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n nd
    MOVE s-i TO sc-hl
    MOVE nd-i TO sc-nl
    IF sc-nl = 0
        CALL "rt_throw" USING "ValueError\" "substr_count(): Argument #2 ($needle) cannot be empty\"
        GOBACK
    END-IF
    MOVE 0 TO sc-off
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n sc-off
    END-IF
    IF sc-off < 0
        ADD sc-hl TO sc-off
    END-IF
    IF sc-off < 0 OR sc-off > sc-hl
        CALL "rt_throw" USING "ValueError\" "substr_count(): Argument #3 ($offset) must be contained in argument #1 ($haystack)\"
        GOBACK
    END-IF
    COMPUTE sc-len = sc-hl - sc-off
    IF BI-ARGC >= 4
        CALL "bi_arg" USING BI-CALL four-n v
        IF v-t NOT = T-NULL
            CALL "bi_int" USING BI-CALL four-n sc-len
            IF sc-len < 0
                ADD sc-hl TO sc-len
                SUBTRACT sc-off FROM sc-len
            END-IF
            IF sc-len < 0 OR sc-len > sc-hl - sc-off
                CALL "rt_throw" USING "ValueError\" "substr_count(): Argument #4 ($length) must be contained in argument #1 ($haystack)\"
                GOBACK
            END-IF
        END-IF
    END-IF
    MOVE 0 TO sc-cnt
    COMPUTE sc-lim = sc-len - sc-nl
    MOVE 0 TO sc-i
    PERFORM UNTIL sc-i > sc-lim
        MOVE 1 TO sc-m
        PERFORM VARYING sc-j FROM 0 BY 1
                UNTIL sc-j >= sc-nl OR sc-m = 0
            IF g-heap(s-h + sc-off + sc-i + sc-j:1)
                    NOT = g-heap(nd-h + sc-j:1)
                MOVE 0 TO sc-m
            END-IF
        END-PERFORM
        IF sc-m = 1
            ADD 1 TO sc-cnt
            ADD sc-nl TO sc-i
        ELSE
            ADD 1 TO sc-i
        END-IF
    END-PERFORM
    CALL "bi_ret_int" USING BI-CALL sc-cnt
    GOBACK.
END PROGRAM bi_substr_count.
