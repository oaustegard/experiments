>>SOURCE FORMAT IS FREE
*> file_exists(path): a file or a directory
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_file_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 path-b PIC X(1028).
01 kind  BINARY-LONG.
01 info  PIC X(16).
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "path_stat" USING BI-CALL path-b kind info
    MOVE 0 TO flag
    IF kind > 0 MOVE 1 TO flag END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_file_exists.
