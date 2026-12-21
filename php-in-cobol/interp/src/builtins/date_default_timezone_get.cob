>>SOURCE FORMAT IS FREE
*> date_default_timezone_get(): the zone name set by date_default_timezone_set,
*> UTC when none was set
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_date_default_timezone_get.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    IF g-tz-len = 0
        CALL "str_make" USING "UTC" 3 BI-RESULT
    ELSE
        CALL "str_make" USING g-tz g-tz-len BI-RESULT
    END-IF
    GOBACK.
END PROGRAM bi_date_default_timezone_get.
