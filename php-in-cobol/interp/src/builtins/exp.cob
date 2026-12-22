>>SOURCE FORMAT IS FREE
*> exp(num): x = k ln 2 + rest, the series on the rest, then scaled by 2**k
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_expx.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s    BINARY-LONG.
01 e    BINARY-LONG.
01 m    BINARY-DOUBLE UNSIGNED.
01 x    PIC S9(5)V9(33).
01 rest PIC S9(5)V9(33).
01 term PIC S9(3)V9(35).
01 acc  PIC S9(5)V9(33).
01 ln2  PIC S9(3)V9(35) VALUE 0.69314718055994530941723212145817657.
01 k    BINARY-LONG.
01 k1   BINARY-LONG.
01 k2   BINARY-LONG.
01 i    BINARY-LONG.
01 sc   BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
01 p-bits BINARY-DOUBLE UNSIGNED.
01 p-out  BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING p-bits p-out.
    CALL "fp_unpack" USING p-bits s e m
    IF e = 2047
        IF m = 0 AND s = 1
            MOVE 0 TO p-out
        ELSE
            MOVE p-bits TO p-out
        END-IF
        GOBACK
    END-IF
    *> |x| >= 2**10 overflows or underflows; |x| < 2**-60 rounds to 1
    IF e >= 1033
        IF s = 1
            MOVE 0 TO p-out
        ELSE
            MOVE 9218868437227405312 TO p-out
        END-IF
        GOBACK
    END-IF
    IF e < 963
        MOVE 4607182418800017408 TO p-out
        GOBACK
    END-IF
    CALL "fp_dec" USING p-bits x
    COMPUTE k ROUNDED = x / ln2
    COMPUTE rest = x - k * ln2
    MOVE 1 TO acc term
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 40
        COMPUTE term = term * rest / i
        IF term = 0 EXIT PERFORM END-IF
        COMPUTE acc = acc + term
    END-PERFORM
    CALL "dec_fp" USING acc p-out
    COMPUTE k1 = k / 2
    COMPUTE k2 = k - k1
    COMPUTE sc = (1023 + k1) * 4503599627370496
    CALL "fp_mul" USING p-out sc p-out
    COMPUTE sc = (1023 + k2) * 4503599627370496
    CALL "fp_mul" USING p-out sc p-out
    GOBACK.
END PROGRAM fp_expx.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_exp.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.

01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 a     BINARY-DOUBLE UNSIGNED.
01 b     BINARY-DOUBLE UNSIGNED.
01 r     BINARY-DOUBLE UNSIGNED.
01 okf   BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_float" USING BI-CALL one-n a okf
    IF okf = 0 GOBACK END-IF
    CALL "fp_expx" USING a r
    CALL "bi_ret_float" USING BI-CALL r
    GOBACK.
END PROGRAM bi_exp.
