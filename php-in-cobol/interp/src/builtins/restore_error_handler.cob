>>SOURCE FORMAT IS FREE
*> restore_error_handler(): reinstate the handler that set_error_handler replaced; always true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_restore_error_handler.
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
    IF g-errh-sp > 0
        MOVE g-errh-et(g-errh-sp) TO g-errh-t
        MOVE g-errh-eh(g-errh-sp) TO g-errh-h
        MOVE g-errh-ei(g-errh-sp) TO g-errh-i
        MOVE g-errh-eo(g-errh-sp) TO g-errh-on
        SUBTRACT 1 FROM g-errh-sp
    ELSE
        MOVE 0 TO g-errh-on
    END-IF
    MOVE T-TRUE TO R-T
    GOBACK.
END PROGRAM bi_restore_error_handler.
