>>SOURCE FORMAT IS FREE
*> is_resource(value)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_is_resource.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n   BINARY-LONG VALUE 1.
01 flag    BINARY-LONG.
01 ok      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    MOVE 0 TO flag
    IF v-t = T-RES CALL "stream_open" USING v-h flag END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_is_resource.
