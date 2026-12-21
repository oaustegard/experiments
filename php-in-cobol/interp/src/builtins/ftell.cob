>>SOURCE FORMAT IS FREE
*> ftell handle: the stream's position, or false
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ftell.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 sid     BINARY-DOUBLE SIGNED.
01 hid     BINARY-LONG.
01 ps      BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "stream_id" USING BI-CALL one-n sid
    MOVE T-FALSE TO R-T
    IF sid < 1 OR sid > g-nstm GOBACK END-IF
    MOVE sid TO hid
    IF sm-open(hid) NOT = 1 GOBACK END-IF
    MOVE sm-pos(hid) TO ps
    CALL "bi_ret_int" USING BI-CALL ps
    GOBACK.
END PROGRAM bi_ftell.
