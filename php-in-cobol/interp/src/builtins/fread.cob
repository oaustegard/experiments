>>SOURCE FORMAT IS FREE
*> fread handle length: up to length bytes from the stream's position. The
*> result points into the heap where the file was read: no copy is made.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_fread.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 sid     BINARY-DOUBLE SIGNED.
01 want    BINARY-DOUBLE SIGNED.
01 hid     BINARY-LONG.
01 avail   BINARY-LONG.
01 cnt     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "stream_id" USING BI-CALL one-n sid
    CALL "bi_int" USING BI-CALL two-n want
    MOVE T-FALSE TO R-T
    IF sid < 1 OR sid > g-nstm GOBACK END-IF
    MOVE sid TO hid
    IF sm-open(hid) NOT = 1 GOBACK END-IF
    COMPUTE avail = sm-len(hid) - sm-pos(hid)
    IF avail < 0 MOVE 0 TO avail END-IF
    IF want < 0 MOVE 0 TO want END-IF
    IF want <= avail
        MOVE want TO cnt
    ELSE
        MOVE avail TO cnt
        MOVE 1 TO sm-eof(hid)
    END-IF
    MOVE T-STRING TO R-T
    IF cnt > 0
        COMPUTE R-H = sm-h(hid) + sm-pos(hid)
    ELSE
        MOVE 1 TO R-H
    END-IF
    MOVE cnt TO R-I
    ADD cnt TO sm-pos(hid)
    GOBACK.
END PROGRAM bi_fread.
