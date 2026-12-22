>>SOURCE FORMAT IS FREE
*> lcfirst(string)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_lcfirst.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 zc PIC X.
01 o BINARY-LONG.
01 l BINARY-LONG.

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE T-STRING TO R-T
    MOVE g-htop TO o
    MOVE s-i TO l
    IF l > 0
        MOVE g-heap(s-h:l) TO g-heap(o:l)
        MOVE g-heap(o:1) TO zc
        IF zc >= "A" AND zc <= "Z"
            MOVE FUNCTION LOWER-CASE(zc) TO g-heap(o:1)
        END-IF
        ADD l TO g-htop
    END-IF
    MOVE o TO R-H
    MOVE l TO R-I
    GOBACK.
END PROGRAM bi_lcfirst.
