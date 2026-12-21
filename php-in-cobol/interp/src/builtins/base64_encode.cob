>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_base64_encode.
*> base64_encode(string): standard alphabet with '=' padding, the inverse
*> of bi_base64_decode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n    BINARY-LONG VALUE 1.
01 ok       BINARY-LONG.
01 i        BINARY-LONG.
01 l        BINARY-LONG.
01 o        BINARY-LONG.
01 j        BINARY-LONG.
01 b0       BINARY-LONG.
01 b1       BINARY-LONG.
01 b2       BINARY-LONG.
01 c0       BINARY-LONG.
01 c1       BINARY-LONG.
01 c2       BINARY-LONG.
01 c3       BINARY-LONG.
01 q1       BINARY-LONG.
01 q2       BINARY-LONG.
01 r0       BINARY-LONG.
01 r1       BINARY-LONG.
01 r2       BINARY-LONG.
01 pv       BINARY-LONG.
01 chv       BINARY-LONG.
01 pad-chr  PIC X VALUE "=".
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
    PERFORM VARYING i FROM 1 BY 3 UNTIL i > l
        COMPUTE b0 = FUNCTION ORD(g-heap(s-h + i - 1:1)) - 1
        MOVE 0 TO b1
        MOVE 0 TO b2
        IF i + 1 <= l
            COMPUTE b1 = FUNCTION ORD(g-heap(s-h + i:1)) - 1
        END-IF
        IF i + 2 <= l
            COMPUTE b2 = FUNCTION ORD(g-heap(s-h + i + 1:1)) - 1
        END-IF
        DIVIDE b0 BY 4 GIVING c0 REMAINDER r0
        DIVIDE b1 BY 16 GIVING q1 REMAINDER r1
        COMPUTE c1 = r0 * 16 + q1
        DIVIDE b2 BY 64 GIVING q2 REMAINDER r2
        COMPUTE c2 = r1 * 4 + q2
        MOVE r2 TO c3
        MOVE c0 TO pv
        PERFORM put-six
        MOVE c1 TO pv
        PERFORM put-six
        IF i + 1 <= l
            MOVE c2 TO pv
            PERFORM put-six
        ELSE
            PERFORM put-pad
        END-IF
        IF i + 2 <= l
            MOVE c3 TO pv
            PERFORM put-six
        ELSE
            PERFORM put-pad
        END-IF
    END-PERFORM
    ADD j TO g-htop
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE j TO R-I
    GOBACK.

*> append the base64 character for the 6-bit value pv
put-six.
    EVALUATE TRUE
        WHEN pv < 26
            COMPUTE chv = pv + 65
        WHEN pv < 52
            COMPUTE chv = pv + 71
        WHEN pv < 62
            COMPUTE chv = pv - 4
        WHEN pv = 62
            MOVE 43 TO chv
        WHEN OTHER
            MOVE 47 TO chv
    END-EVALUATE
    MOVE FUNCTION CHAR(chv + 1) TO g-heap(o + j:1)
    ADD 1 TO j.

*> append the padding character
put-pad.
    MOVE pad-chr TO g-heap(o + j:1)
    ADD 1 TO j.

END PROGRAM bi_base64_encode.
