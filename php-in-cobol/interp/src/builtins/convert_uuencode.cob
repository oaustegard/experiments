>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_convert_uuencode.
*> convert_uuencode(string): lines of at most 45 input bytes, each starting
*> with the length char (32 + n), then 4 chars per 3 bytes; 0 is written as
*> a backquote. The output ends with a "`" line.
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
01 p        BINARY-LONG.
01 n        BINARY-LONG.
01 g        BINARY-LONG.
01 idx      BINARY-LONG.
01 b0       BINARY-LONG.
01 b1       BINARY-LONG.
01 b2       BINARY-LONG.
01 q        BINARY-LONG.
01 r        BINARY-LONG.
01 ev       BINARY-LONG.
01 ech       BINARY-LONG.
01 lf-c     BINARY-LONG VALUE 10.
01 bq-c     BINARY-LONG VALUE 96.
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
    MOVE 0 TO p
    PERFORM UNTIL p >= l
        COMPUTE n = l - p
        IF n > 45 MOVE 45 TO n END-IF
        COMPUTE ech = n + 32
        MOVE FUNCTION CHAR(ech + 1) TO g-heap(o + j:1)
        ADD 1 TO j
        PERFORM VARYING g FROM 0 BY 3 UNTIL g >= n
            COMPUTE idx = s-h + p + g
            COMPUTE b0 = FUNCTION ORD(g-heap(idx:1)) - 1
            MOVE 0 TO b1
            MOVE 0 TO b2
            IF g + 1 < n
                COMPUTE idx = s-h + p + g + 1
                COMPUTE b1 = FUNCTION ORD(g-heap(idx:1)) - 1
            END-IF
            IF g + 2 < n
                COMPUTE idx = s-h + p + g + 2
                COMPUTE b2 = FUNCTION ORD(g-heap(idx:1)) - 1
            END-IF
            *> 3 bytes -> 4 six-bit values
            DIVIDE b0 BY 4 GIVING q REMAINDER r
            MOVE q TO ev
            PERFORM EMIT-ENC
            COMPUTE ev = r * 16
            DIVIDE b1 BY 16 GIVING q REMAINDER r
            ADD q TO ev
            PERFORM EMIT-ENC
            COMPUTE ev = r * 4
            DIVIDE b2 BY 64 GIVING q REMAINDER r
            ADD q TO ev
            PERFORM EMIT-ENC
            MOVE r TO ev
            PERFORM EMIT-ENC
        END-PERFORM
        MOVE FUNCTION CHAR(lf-c + 1) TO g-heap(o + j:1)
        ADD 1 TO j
        ADD n TO p
    END-PERFORM
    MOVE bq-c TO ech
    MOVE FUNCTION CHAR(ech + 1) TO g-heap(o + j:1)
    ADD 1 TO j
    MOVE FUNCTION CHAR(lf-c + 1) TO g-heap(o + j:1)
    ADD 1 TO j
    ADD j TO g-htop
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE j TO R-I
    GOBACK.

*> write the 6-bit value ev as a uuencode char
EMIT-ENC.
    IF ev = 0
        MOVE bq-c TO ech
    ELSE
        COMPUTE ech = ev + 32
    END-IF
    MOVE FUNCTION CHAR(ech + 1) TO g-heap(o + j:1)
    ADD 1 TO j.

END PROGRAM bi_convert_uuencode.
