>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_quoted_printable_encode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok     BINARY-LONG.
01 i      BINARY-LONG.
01 l      BINARY-LONG.
01 o      BINARY-LONG.
01 b      BINARY-LONG.
01 nb     BINARY-LONG.
01 hi     BINARY-LONG.
01 lo     BINARY-LONG.
01 lp     BINARY-LONG.
01 cur    BINARY-LONG.
01 hexdigits PIC X(16) VALUE "0123456789ABCDEF".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    MOVE g-htop TO lp
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l
        COMPUTE b = FUNCTION ORD(g-heap(s-h + i - 1:1)) - 1
        MOVE 0 TO nb
        IF i < l
            COMPUTE nb = FUNCTION ORD(g-heap(s-h + i:1)) - 1
        END-IF
        IF b = 13 AND nb = 10
            *> CRLF is kept as is and starts a new line
            MOVE X"0D" TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            MOVE X"0A" TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO i
            MOVE g-htop TO lp
        ELSE
            IF b < 32 OR b = 127 OR b >= 128 OR b = 61
               OR (b = 32 AND nb = 13)
                *> must be encoded: "=XX" must fit on the line
                COMPUTE cur = g-htop - lp
                IF cur + 3 > 74
                    MOVE X"3D" TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    MOVE X"0D" TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    MOVE X"0A" TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    MOVE g-htop TO lp
                END-IF
                DIVIDE b BY 16 GIVING hi REMAINDER lo
                MOVE X"3D" TO g-heap(g-htop:1)
                ADD 1 TO g-htop
                MOVE hexdigits(hi + 1:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
                MOVE hexdigits(lo + 1:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            ELSE
                COMPUTE cur = g-htop - lp
                IF cur + 1 > 75
                    MOVE X"3D" TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    MOVE X"0D" TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    MOVE X"0A" TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    MOVE g-htop TO lp
                END-IF
                MOVE g-heap(s-h + i - 1:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-IF
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_quoted_printable_encode.
