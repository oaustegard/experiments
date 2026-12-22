>>SOURCE FORMAT IS FREE
*> rawurlencode(string)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_rawurlencode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 raw-f BINARY-LONG VALUE 1.
01 o BINARY-LONG.

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE g-htop TO o
    CALL "url_encode_raw" USING s raw-f
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_rawurlencode.
