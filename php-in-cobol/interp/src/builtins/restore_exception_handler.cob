>>SOURCE FORMAT IS FREE
*> restore_exception_handler(): reinstate the handler that set_exception_handler replaced; always true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_restore_exception_handler.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n zero-n ok
    IF ok = 0 GOBACK END-IF
    IF g-exhs-sp > 0
        MOVE g-exhs-et(g-exhs-sp) TO g-exh-t
        MOVE g-exhs-eh(g-exhs-sp) TO g-exh-h
        MOVE g-exhs-ei(g-exhs-sp) TO g-exh-i
        MOVE g-exhs-eo(g-exhs-sp) TO g-exh-set
        SUBTRACT 1 FROM g-exhs-sp
    ELSE
        MOVE 0 TO g-exh-set
    END-IF
    MOVE T-TRUE TO R-T
    GOBACK.
END PROGRAM bi_restore_exception_handler.
