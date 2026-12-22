>>SOURCE FORMAT IS FREE
*> Elementary functions for the math builtins, without libm. A double is
*> converted exactly to a fixed-point decimal, the series is summed there and
*> the result is rounded back once (fp_parse), so results match a correctly
*> rounded libm. High precision: 33 decimals.
*>   bi_float BI-CALL n bits ok   argument n as a double (TypeError otherwise)
*>   bi_ret_float BI-CALL bits    return a double
*>   fp_dec bits dec              double to decimal (|x| < 10**4)
*>   dec_fp dec bits              decimal to the nearest double
*>   fp_ln bits dec               natural logarithm of a finite positive double
*>   fp_sqrt bits bits            correctly rounded square root
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_float.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 st    BINARY-LONG.
01 msg   PIC X(200).
01 ed1   PIC Z9.
01 tname PIC X(8).
01 dnm   PIC X(64).
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==w==.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n    BINARY-LONG.
01 p-bits BINARY-DOUBLE UNSIGNED.
01 p-ok   BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-n p-bits p-ok.
    MOVE 1 TO p-ok
    CALL "bi_arg" USING BI-CALL p-n v
    MOVE SPACES TO tname
    EVALUATE v-t
        WHEN T-ARRAY MOVE "array" TO tname
        WHEN T-UOBJ WHEN T-OBJECT WHEN T-CLOSURE MOVE "object" TO tname
        WHEN T-STRING
            CALL "val_numstr" USING v w st
            IF st NOT = 0 MOVE "string" TO tname END-IF
    END-EVALUATE
    IF tname NOT = SPACES
        MOVE 0 TO p-ok
        MOVE p-n TO ed1
        MOVE SPACES TO msg
        STRING BI-NAME DELIMITED BY SPACE "(): Argument #" DELIMITED BY SIZE
            FUNCTION TRIM(ed1) " must be of type float, " DELIMITED BY SIZE
            tname DELIMITED BY SPACE " given\" DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "TypeError\" msg
        GOBACK
    END-IF
    CALL "val_float" USING v p-bits
    GOBACK.
END PROGRAM bi_float.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ret_float.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 b  BINARY-DOUBLE UNSIGNED.
01 bs REDEFINES b BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-bits BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING BI-CALL p-bits.
    MOVE p-bits TO b
    MOVE T-FLOAT TO R-T
    MOVE 0 TO R-H
    MOVE bs TO R-I
    GOBACK.
END PROGRAM bi_ret_float.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_dec.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s   BINARY-LONG.
01 e   BINARY-LONG.
01 m   BINARY-DOUBLE UNSIGNED.
01 big PIC S9(5)V9(33).
01 k   BINARY-LONG.
01 pw  PIC 9(38).
LINKAGE SECTION.
01 p-bits BINARY-DOUBLE UNSIGNED.
01 p-dec  PIC S9(5)V9(33).
PROCEDURE DIVISION USING p-bits p-dec.
    CALL "fp_unpack" USING p-bits s e m
    IF e = 0
        MOVE 1 TO e
    ELSE
        ADD 4503599627370496 TO m
    END-IF
    COMPUTE k = e - 1075
    IF k < -112
        MOVE 0 TO big
    ELSE
        COMPUTE pw = 2 ** (0 - k)
        COMPUTE big = m / pw
    END-IF
    IF s = 1 COMPUTE big = 0 - big END-IF
    MOVE big TO p-dec
    GOBACK.
END PROGRAM fp_dec.

IDENTIFICATION DIVISION.
PROGRAM-ID. dec_fp.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 u     PIC 9(5)V9(33).
01 whole PIC 9(5).
01 frac  PIC 9(33).
01 r     PIC 9(38).
01 w     PIC 9(38).
01 d     PIC 9(38).
01 e     BINARY-LONG.
01 s     BINARY-LONG.
01 sticky BINARY-LONG.
01 ten33 PIC 9(38) VALUE 1000000000000000000000000000000000.
LINKAGE SECTION.
01 p-dec  PIC S9(5)V9(33).
01 p-bits BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING p-dec p-bits.
    MOVE 0 TO s sticky
    IF p-dec < 0 MOVE 1 TO s END-IF
    MOVE p-dec TO u
    MOVE u TO whole
    COMPUTE frac = (u - whole) * ten33
    MOVE whole TO r
    MOVE 1078 TO e
    IF r = 0 AND frac = 0
        CALL "fp_pack" USING s e r sticky p-bits
        GOBACK
    END-IF
    PERFORM UNTIL r >= 36028797018963968
        COMPUTE w = frac * 65536
        DIVIDE w BY ten33 GIVING d REMAINDER frac
        COMPUTE r = r * 65536 + d
        SUBTRACT 16 FROM e
    END-PERFORM
    IF frac NOT = 0 MOVE 1 TO sticky END-IF
    CALL "fp_pack" USING s e r sticky p-bits
    GOBACK.
END PROGRAM dec_fp.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_ln.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s    BINARY-LONG.
01 e    BINARY-LONG.
01 m    BINARY-DOUBLE UNSIGNED.
01 ex   BINARY-LONG.
01 mant PIC S9(3)V9(34).
01 z    PIC S9(3)V9(34).
01 z2   PIC S9(3)V9(34).
01 pw   PIC S9(3)V9(34).
01 term PIC S9(3)V9(34).
01 acc  PIC S9(3)V9(34).
01 k    BINARY-LONG.
01 ln2  PIC S9(3)V9(34) VALUE 0.6931471805599453094172321214581766.
LINKAGE SECTION.
01 p-bits BINARY-DOUBLE UNSIGNED.
01 p-dec  PIC S9(5)V9(33).
PROCEDURE DIVISION USING p-bits p-dec.
    CALL "fp_unpack" USING p-bits s e m
    IF e = 0
        MOVE 1 TO e
        PERFORM UNTIL m >= 4503599627370496
            MULTIPLY 2 BY m
            SUBTRACT 1 FROM e
        END-PERFORM
    ELSE
        ADD 4503599627370496 TO m
    END-IF
    COMPUTE ex = e - 1023
    COMPUTE mant = m / 4503599627370496
    IF mant > 1.41421356237
        COMPUTE mant = mant / 2
        ADD 1 TO ex
    END-IF
    COMPUTE z = (mant - 1) / (mant + 1)
    COMPUTE z2 = z * z
    MOVE z TO pw acc
    PERFORM VARYING k FROM 3 BY 2 UNTIL k > 61
        COMPUTE pw = pw * z2
        COMPUTE term = pw / k
        IF term = 0 EXIT PERFORM END-IF
        ADD term TO acc
    END-PERFORM
    COMPUTE p-dec = ex * ln2 + 2 * acc
    GOBACK.
END PROGRAM fp_ln.

IDENTIFICATION DIVISION.
PROGRAM-ID. fp_sqrt.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 s   BINARY-LONG.
01 e   BINARY-LONG.
01 m   BINARY-DOUBLE UNSIGNED.
01 ex  BINARY-LONG.
01 half-e BINARY-LONG.
01 odd BINARY-LONG.
01 nn  PIC 9(38).
01 q   PIC 9(38).
01 q2  PIC 9(38).
01 sticky BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
LINKAGE SECTION.
01 p-bits BINARY-DOUBLE UNSIGNED.
01 p-out  BINARY-DOUBLE UNSIGNED.
PROCEDURE DIVISION USING p-bits p-out.
    CALL "fp_unpack" USING p-bits s e m
    EVALUATE TRUE
        WHEN e = 0 AND m = 0
        WHEN e = 2047 AND (m NOT = 0 OR s = 0)
            MOVE p-bits TO p-out
        WHEN s = 1
            MOVE 9221120237041090560 TO p-out
        WHEN OTHER
            IF e = 0
                MOVE 1 TO e
                PERFORM UNTIL m >= 4503599627370496
                    MULTIPLY 2 BY m
                    SUBTRACT 1 FROM e
                END-PERFORM
            ELSE
                ADD 4503599627370496 TO m
            END-IF
            *> x = m * 2**ex; make ex even and give the root 56 bits
            COMPUTE ex = e - 1075
            COMPUTE nn = m * 288230376151711744
            SUBTRACT 58 FROM ex
            DIVIDE ex BY 2 GIVING half-e REMAINDER odd
            IF odd NOT = 0
                MULTIPLY 2 BY nn
                SUBTRACT 1 FROM ex
            END-IF
            COMPUTE half-e = ex / 2
            COMPUTE q = FUNCTION INTEGER(FUNCTION SQRT(nn))
            PERFORM 4 TIMES
                COMPUTE q2 = nn / q
                COMPUTE q = (q + q2) / 2
            END-PERFORM
            PERFORM UNTIL q * q <= nn
                SUBTRACT 1 FROM q
            END-PERFORM
            PERFORM UNTIL (q + 1) * (q + 1) > nn
                ADD 1 TO q
            END-PERFORM
            MOVE 0 TO sticky
            IF q * q NOT = nn MOVE 1 TO sticky END-IF
            COMPUTE e = half-e + 1078
            CALL "fp_pack" USING zero-n e q sticky p-out
    END-EVALUATE
    GOBACK.
END PROGRAM fp_sqrt.
