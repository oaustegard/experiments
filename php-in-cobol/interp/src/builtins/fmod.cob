>>SOURCE FORMAT IS FREE
*> fmod(x, y): the exact remainder, with the sign of x
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_fmod.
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
01 rm BINARY-DOUBLE UNSIGNED.
01 qq BINARY-DOUBLE UNSIGNED.
01 rr PIC 9(38).
01 n  BINARY-LONG.
01 i  BINARY-LONG.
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
        WHEN ea = 2047 OR (eb = 2047 AND mb NOT = 0) OR (eb = 0 AND mb = 0)
            MOVE 9221120237041090560 TO r
        WHEN eb = 2047 OR (ea = 0 AND ma = 0)
            MOVE a TO r
        WHEN OTHER
            IF ea = 0 MOVE 1 TO ea ELSE ADD 4503599627370496 TO ma END-IF
            IF eb = 0 MOVE 1 TO eb ELSE ADD 4503599627370496 TO mb END-IF
            PERFORM UNTIL ma >= 4503599627370496
                MULTIPLY 2 BY ma
                SUBTRACT 1 FROM ea
            END-PERFORM
            PERFORM UNTIL mb >= 4503599627370496
                MULTIPLY 2 BY mb
                SUBTRACT 1 FROM eb
            END-PERFORM
            IF ea < eb
                MOVE a TO r
            ELSE
                DIVIDE ma BY mb GIVING qq REMAINDER rm
                COMPUTE n = ea - eb
                PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
                    ADD rm TO rm
                    IF rm >= mb SUBTRACT mb FROM rm END-IF
                END-PERFORM
                COMPUTE rr = rm * 8
                CALL "fp_pack" USING sa eb rr zero-n r
            END-IF
    END-EVALUATE
    CALL "bi_ret_float" USING BI-CALL r
    GOBACK.
END PROGRAM bi_fmod.
