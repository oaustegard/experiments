>>SOURCE FORMAT IS FREE
*> fseek handle offset [whence]: moves the position; 0 on success, -1 when the
*> position would be before the start. whence: 0 SEEK_SET, 1 SEEK_CUR, 2 SEEK_END.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_fseek.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 sid     BINARY-DOUBLE SIGNED.
01 offs     BINARY-DOUBLE SIGNED.
01 whence  BINARY-DOUBLE SIGNED.
01 hid     BINARY-LONG.
01 base    BINARY-DOUBLE SIGNED.
01 np      BINARY-DOUBLE SIGNED.
01 res     BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "stream_id" USING BI-CALL one-n sid
    CALL "bi_int" USING BI-CALL two-n offs
    MOVE 0 TO whence
    IF BI-ARGC = 3 CALL "bi_int" USING BI-CALL three-n whence END-IF
    MOVE -1 TO res
    IF sid < 1 OR sid > g-nstm GOBACK END-IF
    MOVE sid TO hid
    IF sm-open(hid) NOT = 1 GOBACK END-IF
    EVALUATE whence
        WHEN 0 MOVE 0 TO base
        WHEN 1 MOVE sm-pos(hid) TO base
        WHEN 2 MOVE sm-len(hid) TO base
        WHEN OTHER GOBACK
    END-EVALUATE
    COMPUTE np = base + offs
    IF np >= 0
        MOVE np TO sm-pos(hid)
        MOVE 0 TO sm-eof(hid)
        MOVE 0 TO res
    END-IF
    CALL "bi_ret_int" USING BI-CALL res
    GOBACK.
END PROGRAM bi_fseek.
