>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_quotemeta.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok     BINARY-LONG.
01 p      BINARY-LONG.
01 o      BINARY-LONG.
01 src-b  BINARY-LONG.
01 src-n  BINARY-LONG.
01 cc     PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-h TO src-b
    MOVE s-i TO src-n
    MOVE g-htop TO o
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > src-n
        MOVE g-heap(src-b + p - 1:1) TO cc
        IF cc = "." OR cc = "\" OR cc = "+" OR cc = "*" OR cc = "?"
           OR cc = "[" OR cc = "^" OR cc = "]" OR cc = "$"
           OR cc = "(" OR cc = ")" OR cc = x"00"
            MOVE "\" TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-IF
        MOVE cc TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_quotemeta.
