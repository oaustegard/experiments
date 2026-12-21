>>SOURCE FORMAT IS FREE
*> Stream resources. A resource id is the stream number (index in g-stm) plus 4,
*> as fopen gives it.
*> stream_open(rid, flag): flag 1 when rid is a stream that is still open.
*> stream_id(n, sid): the stream number of argument n, which must be an open
*> stream resource. Any other value, or a closed stream, is unsupported.
IDENTIFICATION DIVISION.
PROGRAM-ID. stream_open.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 sid BINARY-LONG.
LINKAGE SECTION.
01 rid  BINARY-LONG.
01 flag BINARY-LONG.
PROCEDURE DIVISION USING rid flag.
    MOVE 0 TO flag
    COMPUTE sid = rid - 4
    IF sid >= 1 AND sid <= g-nstm
        IF sm-open(sid) = 1 MOVE 1 TO flag END-IF
    END-IF
    GOBACK.
END PROGRAM stream_open.

IDENTIFICATION DIVISION.
PROGRAM-ID. stream_id.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 open-f BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 n   BINARY-LONG.
01 sid BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING BI-CALL n sid.
    CALL "bi_arg" USING BI-CALL n v
    MOVE 0 TO sid
    IF v-t NOT = T-RES
        CALL "unsupported" USING "a stream function on a value that is not a resource\"
        GOBACK
    END-IF
    CALL "stream_open" USING v-h open-f
    IF open-f = 0
        CALL "unsupported" USING "a stream function on a closed stream\"
        GOBACK
    END-IF
    COMPUTE sid = v-h - 4
    IF sm-dir(sid) = 1
        CALL "unsupported" USING "a stream function on a directory handle\"
        GOBACK
    END-IF
    GOBACK.
END PROGRAM stream_id.
