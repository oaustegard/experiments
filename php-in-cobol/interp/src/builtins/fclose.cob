>>SOURCE FORMAT IS FREE
*> fclose handle: closes a stream; true, or false for an unknown handle
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_fclose.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 sid     BINARY-DOUBLE SIGNED.
01 hid     BINARY-LONG.
01 flag    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "stream_id" USING BI-CALL one-n sid
    MOVE 0 TO flag
    IF sid >= 1 AND sid <= g-nstm
        MOVE sid TO hid
        IF sm-open(hid) = 1
            MOVE 0 TO sm-open(hid)
            MOVE 1 TO flag
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_fclose.
