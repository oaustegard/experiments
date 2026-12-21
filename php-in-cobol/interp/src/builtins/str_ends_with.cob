>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_ends_with.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 se-n1   BINARY-DOUBLE SIGNED.
01 se-n2   BINARY-DOUBLE SIGNED.
01 se-res  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sa
    CALL "bi_str" USING BI-CALL two-n sb
    MOVE sa-i TO se-n1
    MOVE sb-i TO se-n2
    MOVE 0 TO se-res
    IF se-n2 = 0
        MOVE 1 TO se-res
    ELSE
        IF se-n2 <= se-n1
            IF g-heap(sa-h + se-n1 - se-n2:se-n2)
                = g-heap(sb-h:se-n2)
                MOVE 1 TO se-res
            END-IF
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL se-res
    GOBACK.
END PROGRAM bi_str_ends_with.
