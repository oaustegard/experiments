>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_flush.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    *> flush() flushes the system output buffer; in the CLI it does nothing
    *> and returns null (the default result).
    IF BI-MODE = 1 GOBACK END-IF
    GOBACK.
END PROGRAM bi_flush.
