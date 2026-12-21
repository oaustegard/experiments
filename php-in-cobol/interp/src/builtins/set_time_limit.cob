>>SOURCE FORMAT IS FREE
*> set_time_limit(seconds): PHP's execution time limit. This interpreter
*> does not enforce one, so it only returns true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_set_time_limit.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_ret_bool" USING BI-CALL one-n
    GOBACK.
END PROGRAM bi_set_time_limit.
