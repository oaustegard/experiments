>>SOURCE FORMAT IS FREE
*> hypot(x, y): sqrt(x*x + y*y) rounded once
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_hypot.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 2.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.

01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 a     BINARY-DOUBLE UNSIGNED.
01 b     BINARY-DOUBLE UNSIGNED.
01 r     BINARY-DOUBLE UNSIGNED.
01 okf   BINARY-LONG.

01 sa BINARY-LONG.
01 sb BINARY-LONG.
01 ea BINARY-LONG.
01 eb BINARY-LONG.
01 ma BINARY-DOUBLE UNSIGNED.
01 mb BINARY-DOUBLE UNSIGNED.
01 t  BINARY-DOUBLE UNSIGNED.
01 te BINARY-LONG.
01 nn PIC 9(38).
01 bb PIC 9(38).
01 q  PIC 9(38).
01 q2 PIC 9(38).
01 pw PIC 9(38).
01 d  BINARY-LONG.
01 sticky BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_float" USING BI-CALL one-n a okf
    IF okf = 0 GOBACK END-IF
    CALL "bi_float" USING BI-CALL two-n b okf
    IF okf = 0 GOBACK END-IF

    CALL "fp_unpack" USING a sa ea ma
    CALL "fp_unpack" USING b sb eb mb
    EVALUATE TRUE
        WHEN (ea = 2047 AND ma = 0) OR (eb = 2047 AND mb = 0)
            MOVE 9218868437227405312 TO r
        WHEN ea = 2047 OR eb = 2047
            MOVE 9221120237041090560 TO r
        WHEN OTHER
            IF ea = 0 MOVE 1 TO ea ELSE ADD 4503599627370496 TO ma END-IF
            IF eb = 0 MOVE 1 TO eb ELSE ADD 4503599627370496 TO mb END-IF
            PERFORM UNTIL ma >= 4503599627370496 OR ma = 0
                MULTIPLY 2 BY ma
                SUBTRACT 1 FROM ea
            END-PERFORM
            PERFORM UNTIL mb >= 4503599627370496 OR mb = 0
                MULTIPLY 2 BY mb
                SUBTRACT 1 FROM eb
            END-PERFORM
            IF ma = 0 MOVE -2000 TO ea END-IF
            IF mb = 0 MOVE -2000 TO eb END-IF
            IF eb > ea OR (eb = ea AND mb > ma)
                MOVE ma TO t
                MOVE mb TO ma
                MOVE t TO mb
                MOVE ea TO te
                MOVE eb TO ea
                MOVE te TO eb
            END-IF
            IF ma = 0
                MOVE 0 TO r
            ELSE
                COMPUTE nn = ma * ma * 64
                COMPUTE bb = mb * mb * 64
                MOVE 0 TO sticky
                COMPUTE d = 2 * (ea - eb)
                IF d > 120
                    IF mb NOT = 0 MOVE 1 TO sticky END-IF
                    MOVE 0 TO bb
                ELSE
                    COMPUTE pw = 2 ** d
                    DIVIDE bb BY pw GIVING q REMAINDER q2
                    MOVE q TO bb
                    IF q2 NOT = 0 MOVE 1 TO sticky END-IF
                END-IF
                ADD bb TO nn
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
                IF q * q NOT = nn MOVE 1 TO sticky END-IF
                *> ma * 8 is the root of nn; value = q * 2**(ea - 1078)
                CALL "fp_pack" USING zero-n ea q sticky r
            END-IF
    END-EVALUATE
    CALL "bi_ret_float" USING BI-CALL r
    GOBACK.
END PROGRAM bi_hypot.
