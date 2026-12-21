>>SOURCE FORMAT IS FREE
*> vsprintf(format, array): sprintf with the array's elements as arguments
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_vsprintf.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "format_run" USING BI-CALL one-n BI-RESULT h
    GOBACK.
END PROGRAM bi_vsprintf.
