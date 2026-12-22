>>SOURCE FORMAT IS FREE
*> mb_substr(string, start [, length, encoding])
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mb_substr.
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
01 st BINARY-DOUBLE SIGNED.
01 ln BINARY-DOUBLE SIGNED.
01 n  BINARY-DOUBLE SIGNED.
01 en BINARY-DOUBLE SIGNED.
01 o1 BINARY-LONG.
01 o2 BINARY-LONG.
01 l  BINARY-LONG.

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    IF BI-ARGC >= 4
        MOVE 4 TO enc-n
        CALL "mb_enc" USING BI-CALL enc-n ok
        IF ok = 0 GOBACK END-IF
    END-IF
    CALL "mb_len" USING s n
    CALL "bi_int" USING BI-CALL two-n st
    IF st < 0
        ADD n TO st
        IF st < 0 MOVE 0 TO st END-IF
    END-IF
    IF st > n MOVE n TO st END-IF
    MOVE n TO en
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n a
        IF a-t NOT = T-NULL
            CALL "val_int" USING a ln
            IF ln < 0
                COMPUTE en = n + ln
            ELSE
                IF ln < n - st COMPUTE en = st + ln END-IF
            END-IF
        END-IF
    END-IF
    IF en < st MOVE st TO en END-IF
    CALL "mb_off" USING s st o1
    CALL "mb_off" USING s en o2
    COMPUTE l = o2 - o1
    IF l > 0
        CALL "str_make" USING g-heap(s-h + o1:l) l BI-RESULT
    ELSE
        MOVE 0 TO l
        CALL "str_make" USING g-heap(1:1) l BI-RESULT
    END-IF
    GOBACK.
END PROGRAM bi_mb_substr.
