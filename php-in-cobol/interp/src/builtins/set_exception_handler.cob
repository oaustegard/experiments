>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_set_exception_handler.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    *> the previous handler (null if none) is the result
    MOVE T-NULL TO R-T
    MOVE 0 TO R-H R-I
    IF g-exh-set NOT = 0
        MOVE g-exh-t TO R-T
        MOVE g-exh-h TO R-H
        MOVE g-exh-i TO R-I
    END-IF
    *> push the previous handler so restore_exception_handler can reinstate it
    IF g-exhs-sp < 64
        ADD 1 TO g-exhs-sp
        MOVE R-T TO g-exhs-et(g-exhs-sp)
        MOVE R-H TO g-exhs-eh(g-exhs-sp)
        MOVE R-I TO g-exhs-ei(g-exhs-sp)
        MOVE g-exh-set TO g-exhs-eo(g-exhs-sp)
    END-IF
    CALL "bi_arg" USING BI-CALL one-n s
    MOVE s-t TO g-exh-t
    MOVE s-h TO g-exh-h
    MOVE s-i TO g-exh-i
    MOVE 1 TO g-exh-set
    IF s-t = T-NULL MOVE 0 TO g-exh-set END-IF
    GOBACK.
END PROGRAM bi_set_exception_handler.
