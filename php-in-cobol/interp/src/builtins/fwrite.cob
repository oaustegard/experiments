>>SOURCE FORMAT IS FREE
*> fwrite handle string [length]: writes the string (at most length bytes) to a
*> write stream; the number of bytes written, or false
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_fwrite.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 sid     BINARY-DOUBLE SIGNED.
01 hid     BINARY-LONG.
01 w       BINARY-LONG.
01 n       BINARY-DOUBLE SIGNED.
01 put-ok  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "stream_id" USING BI-CALL one-n sid
    CALL "bi_str" USING BI-CALL two-n s
    MOVE s-i TO w
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n n
        IF n < w MOVE n TO w END-IF
        IF w < 0 MOVE 0 TO w END-IF
    END-IF
    MOVE sid TO hid
    CALL "stream_put" USING hid s-h w put-ok
    IF put-ok = 0
        CALL "bi_ret_bool" USING BI-CALL put-ok
        GOBACK
    END-IF
    CALL "bi_ret_len" USING BI-CALL w
    GOBACK.
END PROGRAM bi_fwrite.
