>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ob_flush.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n   BINARY-LONG VALUE 1.
01 m-flush BINARY-LONG VALUE 4.
01 zero-n  BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF g-oblvl = 0
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    CALL "ob_finish" USING m-flush one-n zero-n
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_ob_flush.
