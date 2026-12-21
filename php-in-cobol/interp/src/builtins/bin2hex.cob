>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_bin2hex.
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
01 hi     BINARY-LONG.
01 lo     BINARY-LONG.
01 hexdigits PIC X(16) VALUE "0123456789abcdef".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l
        COMPUTE b = FUNCTION ORD(g-heap(s-h + i - 1:1)) - 1
        DIVIDE b BY 16 GIVING hi REMAINDER lo
        MOVE hexdigits(hi + 1:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
        MOVE hexdigits(lo + 1:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = l * 2
    GOBACK.
END PROGRAM bi_bin2hex.
