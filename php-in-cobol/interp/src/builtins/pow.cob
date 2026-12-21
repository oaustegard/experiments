>>SOURCE FORMAT IS FREE
*> pow(base, exp): the same as the ** operator (int for int operands
*> when the result fits, float otherwise, negative exponents give floats).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_pow.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==b==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 two-n BINARY-LONG VALUE 2.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n a
    CALL "bi_arg" USING BI-CALL two-n b
    CALL "op_binary" USING B-POW a b res
    MOVE res-t TO R-T
    MOVE res-h TO R-H
    MOVE res-i TO R-I
    GOBACK.
END PROGRAM bi_pow.
