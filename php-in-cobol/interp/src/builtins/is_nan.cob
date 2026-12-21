>>SOURCE FORMAT IS FREE
*> fp_class t i res: the class of a number cell (type t, payload i):
*> res 1 NAN, 2 INF or -INF, 0 otherwise (an int is finite)
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_class.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
01 bits      BINARY-DOUBLE UNSIGNED.
01 bits-s    REDEFINES bits BINARY-DOUBLE SIGNED.
01 cmp       BINARY-LONG.
01 inf-bits  BINARY-DOUBLE UNSIGNED VALUE 9218868437227405312.
01 ninf-bits BINARY-DOUBLE UNSIGNED VALUE 18442240474082181120.
LINKAGE SECTION.
01 p-t   BINARY-LONG.
01 p-i   BINARY-DOUBLE SIGNED.
01 p-res BINARY-LONG.
PROCEDURE DIVISION USING p-t p-i p-res.
    MOVE 0 TO p-res
    IF p-t = T-FLOAT
        MOVE p-i TO bits-s
        CALL "fp_cmp" USING bits bits cmp
        IF cmp = 2
            MOVE 1 TO p-res
        ELSE
            CALL "fp_cmp" USING bits inf-bits cmp
            IF cmp = 0
                MOVE 2 TO p-res
            END-IF
            CALL "fp_cmp" USING bits ninf-bits cmp
            IF cmp = 0
                MOVE 2 TO p-res
            END-IF
        END-IF
    END-IF
    GOBACK.
END PROGRAM fp_class.

*> is_nan(float)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_is_nan.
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
        CALL "unsupported" USING "is_nan of a value that is not a number\"
    END-IF
    CALL "fp_class" USING v-t v-i cls
    MOVE 0 TO flag
    IF cls = 1
        MOVE 1 TO flag
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_is_nan.
