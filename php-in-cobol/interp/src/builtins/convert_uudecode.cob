>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_convert_uudecode.
*> convert_uudecode(string): reads lines, each with a length char (n) and
*> 4-char groups, and writes the first n bytes of each line; a line whose
*> length is 0 ends the data. Characters are decoded as (code - 32) mod 64.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n    BINARY-LONG VALUE 1.
01 ok       BINARY-LONG.
01 l        BINARY-LONG.
01 o        BINARY-LONG.
01 j        BINARY-LONG.
01 i        BINARY-LONG.
01 n        BINARY-LONG.
01 k        BINARY-LONG.
01 done     BINARY-LONG.
01 got      BINARY-LONG.
01 idx      BINARY-LONG.
01 d1       BINARY-LONG.
01 d2       BINARY-LONG.
01 d3       BINARY-LONG.
01 d4       BINARY-LONG.
01 bv       BINARY-LONG.
01 q        BINARY-LONG.
01 r        BINARY-LONG.
01 cc       BINARY-LONG.
01 lf-c     BINARY-LONG VALUE 10.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    MOVE 0 TO j
    MOVE 1 TO i
    MOVE 0 TO done
    PERFORM UNTIL i > l OR done = 1
        *> length of this line
        COMPUTE idx = s-h + i - 1
        COMPUTE cc = FUNCTION ORD(g-heap(idx:1)) - 1
        COMPUTE n = FUNCTION MOD(cc - 32, 64)
        IF n = 0
            MOVE 1 TO done
        ELSE
            ADD 1 TO i
            MOVE 0 TO got
            PERFORM UNTIL got >= n OR i > l
                PERFORM READ-SIX
                MOVE bv TO d1
                PERFORM READ-SIX
                MOVE bv TO d2
                PERFORM READ-SIX
                MOVE bv TO d3
                PERFORM READ-SIX
                MOVE bv TO d4
                *> byte 1
                COMPUTE bv = d1 * 4
                DIVIDE d2 BY 16 GIVING q REMAINDER r
                ADD q TO bv
                PERFORM EMIT-BYTE
                *> byte 2
                COMPUTE bv = r * 16
                DIVIDE d3 BY 4 GIVING q REMAINDER r
                ADD q TO bv
                PERFORM EMIT-BYTE
                *> byte 3
                COMPUTE bv = r * 64
                ADD d4 TO bv
                PERFORM EMIT-BYTE
            END-PERFORM
            *> skip to the end of this line
            PERFORM UNTIL i > l
                COMPUTE idx = s-h + i - 1
                COMPUTE cc = FUNCTION ORD(g-heap(idx:1)) - 1
                ADD 1 TO i
                IF cc = lf-c
                    EXIT PERFORM
                END-IF
            END-PERFORM
        END-IF
    END-PERFORM
    ADD j TO g-htop
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE j TO R-I
    GOBACK.

*> read the 6-bit value of the char at i into bv (0 past the end), advance i
READ-SIX.
    IF i > l
        MOVE 0 TO bv
    ELSE
        COMPUTE idx = s-h + i - 1
        COMPUTE cc = FUNCTION ORD(g-heap(idx:1)) - 1
        COMPUTE bv = FUNCTION MOD(cc - 32, 64)
    END-IF
    ADD 1 TO i.

*> write byte bv if the line still needs bytes
EMIT-BYTE.
    IF got < n
        MOVE FUNCTION CHAR(bv + 1) TO g-heap(o + j:1)
        ADD 1 TO j
        ADD 1 TO got
    END-IF.

END PROGRAM bi_convert_uudecode.
