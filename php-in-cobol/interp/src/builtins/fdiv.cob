>>SOURCE FORMAT IS FREE
*> fdiv(num, den): IEEE division, never throws (x/0 gives INF or NAN)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_fdiv.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==b==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 fa    BINARY-DOUBLE UNSIGNED.
01 fa-s  REDEFINES fa BINARY-DOUBLE SIGNED.
01 fb    BINARY-DOUBLE UNSIGNED.
01 fb-s  REDEFINES fb BINARY-DOUBLE SIGNED.
01 fr    BINARY-DOUBLE UNSIGNED.
01 fr-s  REDEFINES fr BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n a
    CALL "bi_arg" USING BI-CALL two-n b
    IF a-t NOT = T-FLOAT AND a-t NOT = T-INT
        CALL "unsupported" USING "fdiv of a value that is not a number\"
    END-IF
    IF b-t NOT = T-FLOAT AND b-t NOT = T-INT
        CALL "unsupported" USING "fdiv of a value that is not a number\"
    END-IF
    IF a-t = T-INT
        CALL "fp_from_int" USING a-i fa
    ELSE
        MOVE a-i TO fa-s
    END-IF
    IF b-t = T-INT
        CALL "fp_from_int" USING b-i fb
    ELSE
        MOVE b-i TO fb-s
    END-IF
    CALL "fp_div" USING fa fb fr
    MOVE T-FLOAT TO R-T
    MOVE 0 TO R-H
    MOVE fr-s TO R-I
    GOBACK.
END PROGRAM bi_fdiv.
