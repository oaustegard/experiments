>>SOURCE FORMAT IS FREE
*> log(num [, base]) and log10(num). fp_logx bits kind out: kind 0 natural,
*> 1 base 10, 2 base 2.
IDENTIFICATION DIVISION.
PROGRAM-ID. fp_logx.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s    BINARY-LONG.
01 e    BINARY-LONG.
01 m    BINARY-DOUBLE UNSIGNED.
01 d    PIC S9(5)V9(33).
01 k      BINARY-LONG.
01 neg-k  BINARY-LONG.
01 ky     BINARY-DOUBLE SIGNED.
01 t      BINARY-DOUBLE UNSIGNED.
01 y      BINARY-DOUBLE UNSIGNED.
01 z      BINARY-DOUBLE UNSIGNED.
01 lt     BINARY-DOUBLE UNSIGNED.
01 part   BINARY-DOUBLE UNSIGNED.
01 ivln10 BINARY-DOUBLE UNSIGNED VALUE 4601495173785380110.
01 log2hi BINARY-DOUBLE UNSIGNED VALUE 4599094494223097856.
01 log2lo BINARY-DOUBLE UNSIGNED VALUE 4420844829172378422.
01 ln2  PIC S9(3)V9(33) VALUE 0.693147180559945309417232121458177.
LINKAGE SECTION.
01 p-bits BINARY-DOUBLE UNSIGNED.
01 p-kind BINARY-LONG.
01 p-out  BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING p-bits p-kind p-out.
    CALL "fp_unpack" USING p-bits s e m
    EVALUATE TRUE
        WHEN e = 0 AND m = 0
            MOVE 18442240474082181120 TO p-out
        WHEN e = 2047 AND (m NOT = 0 OR s = 0)
            MOVE p-bits TO p-out
        WHEN s = 1
            MOVE 9221120237041090560 TO p-out
        WHEN OTHER
            IF p-kind = 1
                PERFORM BASE-10
            ELSE
                CALL "fp_ln" USING p-bits d
                IF p-kind = 2 COMPUTE d = d / ln2 END-IF
                CALL "dec_fp" USING d p-out
            END-IF
    END-EVALUATE
    GOBACK.

*> as glibc: x = 2**y * t, then y*log10_2 (in two parts) + ivln10 * log(t)
BASE-10.
    IF e = 0
        MOVE 1 TO e
        PERFORM UNTIL m >= 4503599627370496
            MULTIPLY 2 BY m
            SUBTRACT 1 FROM e
        END-PERFORM
    ELSE
        ADD 4503599627370496 TO m
    END-IF
    SUBTRACT 4503599627370496 FROM m
    COMPUTE k = e - 1023
    MOVE 0 TO neg-k
    IF k < 0 MOVE 1 TO neg-k END-IF
    ADD neg-k TO k
    COMPUTE t = (1023 - neg-k) * 4503599627370496 + m
    MOVE k TO ky
    CALL "fp_from_int" USING ky y
    CALL "fp_ln" USING t d
    CALL "dec_fp" USING d lt
    CALL "fp_mul" USING ivln10 lt z
    CALL "fp_mul" USING y log2lo part
    CALL "fp_add" USING part z z
    CALL "fp_mul" USING y log2hi part
    CALL "fp_add" USING z part p-out.
END PROGRAM fp_logx.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_log.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.

01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 a     BINARY-DOUBLE UNSIGNED.
01 b     BINARY-DOUBLE UNSIGNED.
01 r     BINARY-DOUBLE UNSIGNED.
01 okf   BINARY-LONG.

01 kind   BINARY-LONG.
01 cres   BINARY-LONG.
01 ten-f  BINARY-DOUBLE UNSIGNED VALUE 4621819117588971520.
01 two-f  BINARY-DOUBLE UNSIGNED VALUE 4611686018427387904.
01 one-f  BINARY-DOUBLE UNSIGNED VALUE 4607182418800017408.
01 zero-f BINARY-DOUBLE UNSIGNED VALUE 0.
01 lb     BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_float" USING BI-CALL one-n a okf
    IF okf = 0 GOBACK END-IF

    MOVE 0 TO kind
    IF BI-ARGC = 2
    CALL "bi_float" USING BI-CALL two-n b okf
    IF okf = 0 GOBACK END-IF

        CALL "fp_cmp" USING b zero-f cres
        IF cres = -1 OR cres = 0
            CALL "rt_throw" USING "ValueError\" "log(): Argument #2 ($base) must be greater than 0\"
            GOBACK
        END-IF
        CALL "fp_cmp" USING b ten-f cres
        IF cres = 0 MOVE 1 TO kind END-IF
        CALL "fp_cmp" USING b two-f cres
        IF cres = 0 MOVE 2 TO kind END-IF
        IF kind = 0
            CALL "fp_cmp" USING b one-f cres
            IF cres = 0
                MOVE 9221120237041090560 TO r
            ELSE
                CALL "fp_logx" USING a kind r
                CALL "fp_logx" USING b kind lb
                CALL "fp_div" USING r lb r
            END-IF
            CALL "bi_ret_float" USING BI-CALL r
            GOBACK
        END-IF
    END-IF
    CALL "fp_logx" USING a kind r
    CALL "bi_ret_float" USING BI-CALL r
    GOBACK.
END PROGRAM bi_log.
