>>SOURCE FORMAT IS FREE
*> is_infinite(float): fp_class (is_nan.cob) gives 2 for INF and -INF, 0 for a finite number
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_is_infinite.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 cls   BINARY-LONG.
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    IF v-t NOT = T-FLOAT AND v-t NOT = T-INT
        CALL "unsupported" USING "infinite of a value that is not a number\"
    END-IF
    CALL "fp_class" USING v-t v-i cls
    MOVE 0 TO flag
    IF cls = 2
        MOVE 1 TO flag
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_is_infinite.
