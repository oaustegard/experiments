>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strrchr.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nd==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fl==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 flag  BINARY-LONG.
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 p     BINARY-LONG.
01 needle-ch    PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n nd
    MOVE 0 TO flag
    IF BI-ARGC = 3
        CALL "bi_arg" USING BI-CALL three-n fl
        CALL "val_bool" USING fl flag
    END-IF
    IF s-i = 0
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    *> only the needle's first byte is searched; an empty needle reads the
    *> terminating NUL byte, as PHP does
    IF nd-i = 0
        MOVE LOW-VALUE TO needle-ch
    ELSE
        MOVE g-heap(nd-h:1) TO needle-ch
    END-IF
    MOVE s-i TO l
    MOVE 0 TO p
    PERFORM VARYING i FROM l BY -1 UNTIL i < 1
        IF g-heap(s-h + i - 1:1) = needle-ch
            COMPUTE p = i - 1
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF i < 1
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    MOVE T-STRING TO R-T
    IF flag = 1
        *> before_needle: the part of the haystack ahead of the match
        MOVE s-h TO R-H
        MOVE p TO R-I
    ELSE
        COMPUTE R-H = s-h + p
        COMPUTE R-I = l - p
    END-IF
    GOBACK.
END PROGRAM bi_strrchr.
