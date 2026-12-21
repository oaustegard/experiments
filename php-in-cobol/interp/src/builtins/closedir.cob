>>SOURCE FORMAT IS FREE
*> closedir handle: closes a directory handle from opendir. The result is null.
*> A value that is not an open directory handle is unsupported.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_closedir.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 sid   BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t NOT = T-RES
        CALL "unsupported" USING "closedir on a value that is not a resource\"
        GOBACK
    END-IF
    COMPUTE sid = v-h - 4
    IF sid < 1 OR sid > g-nstm
        CALL "unsupported" USING "closedir on an unknown resource\"
        GOBACK
    END-IF
    IF sm-dir(sid) NOT = 1 OR sm-open(sid) NOT = 1
        CALL "unsupported" USING "closedir on a handle that is not an open directory\"
        GOBACK
    END-IF
    MOVE 0 TO sm-open(sid)
    GOBACK.
END PROGRAM bi_closedir.
