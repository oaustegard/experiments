>>SOURCE FORMAT IS FREE
*> unserialize(): scalar values only (N; b: i: d: s:). Arrays and objects
*> are not built yet: they make the call return false.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_unserialize.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 buf   PIC X(65536).
01 fbuf  PIC X(65536).
01 sbuf  PIC X(65536).
01 bl    BINARY-LONG.
01 Q2-PREFIX PIC X(2) VALUE ':"'.
01 Q2-SUFFIX PIC X(2) VALUE '";'.
01 p     BINARY-LONG.
01 st    BINARY-LONG.
01 tl    BINARY-LONG.
01 nd    BINARY-LONG.
01 neg   BINARY-LONG.
01 bad   BINARY-LONG.
01 ty    PIC X.
01 num   BINARY-DOUBLE SIGNED.
01 bits  BINARY-DOUBLE UNSIGNED.
01 bits-s REDEFINES bits BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO bl
    MOVE SPACES TO buf
    IF bl > 0 AND bl <= 65536
        MOVE g-heap(s-h:bl) TO buf(1:bl)
    END-IF
    MOVE 0 TO bad
    MOVE 1 TO p
    PERFORM PARSE-ONE
    IF bad = 1
        MOVE T-FALSE TO R-T
        MOVE 0 TO R-H
        MOVE 0 TO R-I
    END-IF
    GOBACK.

*> reads decimal digits at p into num (count in nd), stops at the first non-digit
READ-DIGITS.
    MOVE 0 TO num
    MOVE 0 TO nd
    PERFORM UNTIL p > bl OR buf(p:1) < "0" OR buf(p:1) > "9"
        COMPUTE num = num * 10 + FUNCTION NUMVAL(buf(p:1))
        ADD 1 TO nd
        ADD 1 TO p
    END-PERFORM.

PARSE-ONE.
    IF p > bl
        MOVE 1 TO bad
        EXIT PARAGRAPH
    END-IF
    MOVE buf(p:1) TO ty
    EVALUATE ty
        WHEN "N"
            IF buf(p + 1:1) NOT = ";"
                MOVE 1 TO bad
            ELSE
                MOVE T-NULL TO R-T
                MOVE 0 TO R-H
                MOVE 0 TO R-I
                ADD 2 TO p
            END-IF
        WHEN "b"
            IF buf(p + 1:3) = ":0;"
                MOVE T-FALSE TO R-T
                MOVE 0 TO R-H
                MOVE 0 TO R-I
                ADD 4 TO p
            ELSE
                IF buf(p + 1:3) = ":1;"
                    MOVE T-TRUE TO R-T
                    MOVE 0 TO R-H
                    MOVE 0 TO R-I
                    ADD 4 TO p
                ELSE
                    MOVE 1 TO bad
                END-IF
            END-IF
        WHEN "i"
            IF buf(p + 1:1) NOT = ":"
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            ADD 2 TO p
            MOVE 0 TO neg
            IF buf(p:1) = "-"
                MOVE 1 TO neg
                ADD 1 TO p
            END-IF
            PERFORM READ-DIGITS
            IF nd = 0 OR buf(p:1) NOT = ";"
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            ADD 1 TO p
            IF neg = 1
                COMPUTE num = 0 - num
            END-IF
            MOVE T-INT TO R-T
            MOVE 0 TO R-H
            MOVE num TO R-I
        WHEN "d"
            IF buf(p + 1:1) NOT = ":"
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            ADD 2 TO p
            MOVE p TO st
            PERFORM UNTIL p > bl OR buf(p:1) = ";"
                ADD 1 TO p
            END-PERFORM
            IF p > bl
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            COMPUTE tl = p - st
            IF tl <= 0
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            MOVE SPACES TO fbuf
            MOVE buf(st:tl) TO fbuf(1:tl)
            CALL "fp_parse" USING fbuf tl bits
            MOVE T-FLOAT TO R-T
            MOVE 0 TO R-H
            MOVE bits-s TO R-I
            ADD 1 TO p
        WHEN "s"
            IF buf(p + 1:1) NOT = ":"
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            ADD 2 TO p
            PERFORM READ-DIGITS
            IF nd = 0 OR buf(p:2) NOT = Q2-PREFIX
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            ADD 2 TO p
            MOVE num TO tl
            MOVE p TO st
            IF st + tl + 1 > bl
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            MOVE SPACES TO sbuf
            IF tl > 0
                MOVE buf(st:tl) TO sbuf(1:tl)
            END-IF
            COMPUTE p = st + tl
            IF buf(p:2) NOT = Q2-SUFFIX
                MOVE 1 TO bad
                EXIT PARAGRAPH
            END-IF
            ADD 2 TO p
            CALL "str_make" USING sbuf tl BI-RESULT
        WHEN OTHER
            MOVE 1 TO bad
    END-EVALUATE.
END PROGRAM bi_unserialize.
