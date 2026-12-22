>>SOURCE FORMAT IS FREE
*> get_resources(): an array of the open stream resources, keyed by resource id
*> (the stream number plus 4, as fopen gives it). Closed streams are left out.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_resources.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rv==.
01 zero-n BINARY-LONG VALUE 0.
01 ok     BINARY-LONG.
01 h      BINARY-LONG.
01 sid    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n zero-n ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h
    PERFORM VARYING sid FROM 1 BY 1 UNTIL sid > g-nstm
        IF sm-open(sid) = 1
            MOVE T-INT TO nk-t
            MOVE 0 TO nk-h
            COMPUTE nk-i = sid + 4
            MOVE T-RES TO rv-t
            COMPUTE rv-h = sid + 4
            MOVE 0 TO rv-i
            CALL "arr_set" USING h nk rv
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.
END PROGRAM bi_get_resources.
