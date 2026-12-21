>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_starts_with.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sh==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sn==.
01 two-n   BINARY-LONG VALUE 2.
01 one-n   BINARY-LONG VALUE 1.
01 zero-n  BINARY-LONG VALUE 0.
01 ok      BINARY-LONG.
01 sw-res  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sh
    CALL "bi_str" USING BI-CALL two-n sn
    MOVE 1 TO sw-res
    IF sn-i > sh-i
        MOVE 0 TO sw-res
    END-IF
    IF sw-res = 1 AND sn-i > 0
        IF g-heap(sh-h:sn-i) NOT = g-heap(sn-h:sn-i)
            MOVE 0 TO sw-res
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL sw-res
    GOBACK.
END PROGRAM bi_str_starts_with.
