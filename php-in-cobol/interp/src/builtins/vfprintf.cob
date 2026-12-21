>>SOURCE FORMAT IS FREE
*> vfprintf handle format array: fprintf with the array's elements as arguments
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_vfprintf.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 sid     BINARY-DOUBLE SIGNED.
01 hid     BINARY-LONG.
01 l       BINARY-LONG.
01 put-ok  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL three-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL three-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "stream_id" USING BI-CALL one-n sid
    MOVE sid TO hid
    CALL "format_run" USING BI-CALL two-n v h
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE v-i TO l
    CALL "stream_put" USING hid v-h l put-ok
    IF put-ok = 0
        CALL "bi_ret_bool" USING BI-CALL put-ok
        GOBACK
    END-IF
    CALL "bi_ret_len" USING BI-CALL l
    GOBACK.
END PROGRAM bi_vfprintf.
