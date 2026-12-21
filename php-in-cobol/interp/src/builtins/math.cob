>>SOURCE FORMAT IS FREE
*> Math functions.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_abs.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==n==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 neg-n BINARY-LONG VALUE 30.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "val_num" USING v n st
    IF n-t = T-INT
        IF n-i < 0 CALL "op_unary" USING neg-n n END-IF
    ELSE
        IF n-i < 0 CALL "op_unary" USING neg-n n END-IF
    END-IF
    MOVE n TO BI-RESULT
    GOBACK.
END PROGRAM bi_abs.

*> minmax BI-CALL want: want -1 = min, 1 = max
IDENTIFICATION DIVISION.
PROGRAM-ID. minmax.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==best==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 big-n BINARY-LONG VALUE -1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 slot  BINARY-LONG.
01 cres  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-want BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-want.
    CALL "bi_argc" USING BI-CALL one-n big-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO n
    IF BI-ARGC = 1
        CALL "bi_array_arg" USING BI-CALL one-n h ok
        IF ok = 0 GOBACK END-IF
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                CALL "val_deref" USING e-val(slot) v
                PERFORM CONSIDER
            END-IF
        END-PERFORM
        IF n = 0
            CALL "rt_throw" USING "ValueError\" "min(): Argument #1 ($value) must contain at least one element\"
            GOBACK
        END-IF
    ELSE
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > BI-ARGC
            CALL "bi_arg" USING BI-CALL i v
            PERFORM CONSIDER
        END-PERFORM
    END-IF
    MOVE best TO BI-RESULT
    GOBACK.

CONSIDER.
    ADD 1 TO n
    IF n = 1
        MOVE v TO best
    ELSE
        CALL "val_cmp" USING v best cres
        IF cres = p-want MOVE v TO best END-IF
    END-IF.
END PROGRAM minmax.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_min.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 want BINARY-LONG VALUE -1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "minmax" USING BI-CALL want
    GOBACK.
END PROGRAM bi_min.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_max.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 want BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "minmax" USING BI-CALL want
    GOBACK.
END PROGRAM bi_max.

*> rounding BI-CALL mode: 1 floor, 2 ceil, 3 round (half away from zero)
IDENTIFICATION DIVISION.
PROGRAM-ID. rounding.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 fv    BINARY-DOUBLE UNSIGNED.
01 fr    BINARY-DOUBLE UNSIGNED.
01 frs   REDEFINES fr BINARY-DOUBLE SIGNED.
01 scale-v BINARY-DOUBLE UNSIGNED.
01 ten   BINARY-DOUBLE UNSIGNED VALUE 4621819117588971520.
01 one-f BINARY-DOUBLE UNSIGNED VALUE 4607182418800017408.
01 places BINARY-DOUBLE SIGNED.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-mode.
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "val_float" USING v fv
    MOVE 0 TO places
    IF BI-ARGC = 2 CALL "bi_int" USING BI-CALL two-n places END-IF
    IF places > 300 MOVE 300 TO places END-IF
    IF places < -300 MOVE -300 TO places END-IF
    MOVE one-f TO scale-v
    MOVE places TO n
    IF n < 0 COMPUTE n = 0 - n END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
        CALL "fp_mul" USING scale-v ten scale-v
    END-PERFORM
    IF places > 0 CALL "fp_mul" USING fv scale-v fv END-IF
    IF places < 0 CALL "fp_div" USING fv scale-v fv END-IF
    CALL "fp_trunc_floor" USING fv p-mode fr
    IF places > 0 CALL "fp_div" USING fr scale-v fr END-IF
    IF places < 0 CALL "fp_mul" USING fr scale-v fr END-IF
    MOVE T-FLOAT TO R-T
    MOVE 0 TO R-H
    MOVE frs TO R-I
    GOBACK.
END PROGRAM rounding.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_floor.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "rounding" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_floor.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ceil.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "rounding" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_ceil.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_round.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 3.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "rounding" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_round.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_intdiv.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 a     BINARY-DOUBLE SIGNED.
01 b     BINARY-DOUBLE SIGNED.
01 q     BINARY-DOUBLE SIGNED.
01 r     BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL one-n a
    CALL "bi_int" USING BI-CALL two-n b
    IF b = 0
        CALL "rt_throw" USING "DivisionByZeroError\" "Division by zero\"
        GOBACK
    END-IF
    IF b = -1 AND a = -9223372036854775808
        CALL "rt_throw" USING "ArithmeticError\" "Division of PHP_INT_MIN by -1 is not an integer\"
        GOBACK
    END-IF
    DIVIDE a BY b GIVING q REMAINDER r
    CALL "bi_ret_int" USING BI-CALL q
    GOBACK.
END PROGRAM bi_intdiv.
