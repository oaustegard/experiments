>>SOURCE FORMAT IS FREE
*> set_error_handler(callable): store the handler used by rt_warn; returns the previous one or null.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_set_error_handler.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    IF g-errh-on = 1
        MOVE g-errh-t TO R-T
        MOVE g-errh-h TO R-H
        MOVE g-errh-i TO R-I
    END-IF
    IF g-errh-sp < 64
        ADD 1 TO g-errh-sp
        MOVE g-errh-t TO g-errh-et(g-errh-sp)
        MOVE g-errh-h TO g-errh-eh(g-errh-sp)
        MOVE g-errh-i TO g-errh-ei(g-errh-sp)
        MOVE g-errh-on TO g-errh-eo(g-errh-sp)
    END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t = T-NULL
        MOVE 0 TO g-errh-on
    ELSE
        CALL "arr_share" USING v
        MOVE v-t TO g-errh-t
        MOVE v-h TO g-errh-h
        MOVE v-i TO g-errh-i
        MOVE 1 TO g-errh-on
    END-IF
    GOBACK.
END PROGRAM bi_set_error_handler.
