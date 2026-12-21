>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_soundex.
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
01 nsmall BINARY-LONG.
01 prev-d   PIC X.
01 letter   PIC X.
01 digit  PIC X.
01 outbuf PIC X(4).
01 soundex-table PIC X(26) VALUE "01230120022455012623010202".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE "0000" TO outbuf
    MOVE 0 TO nsmall
    MOVE SPACE TO prev-d
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l OR nsmall >= 4
        COMPUTE b = FUNCTION ORD(g-heap(s-h + i - 1:1)) - 1
        IF b >= 97 AND b <= 122
            COMPUTE b = b - 32
        END-IF
        IF b >= 65 AND b <= 90
            MOVE FUNCTION CHAR(b + 1) TO letter
            COMPUTE b = b - 65 + 1
            MOVE soundex-table(b:1) TO digit
            IF nsmall = 0
                ADD 1 TO nsmall
                MOVE letter TO outbuf(1:1)
                MOVE digit TO prev-d
            ELSE
                IF digit NOT = prev-d
                    IF digit NOT = "0"
                        ADD 1 TO nsmall
                        MOVE digit TO outbuf(nsmall:1)
                    END-IF
                    MOVE digit TO prev-d
                END-IF
            END-IF
        END-IF
    END-PERFORM
    MOVE g-htop TO o
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 4
        MOVE outbuf(i:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE 4 TO R-I
    GOBACK.
END PROGRAM bi_soundex.
