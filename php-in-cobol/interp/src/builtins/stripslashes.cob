>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_stripslashes.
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
01 nx     PIC X.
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
    MOVE 1 TO p
    PERFORM UNTIL p > src-n
        MOVE g-heap(src-b + p - 1:1) TO cc
        IF cc = "\"
            IF p < src-n
                MOVE g-heap(src-b + p:1) TO nx
                IF nx = "0"
                    MOVE x"00" TO g-heap(g-htop:1)
                ELSE
                    MOVE nx TO g-heap(g-htop:1)
                END-IF
                ADD 1 TO g-htop
            END-IF
            ADD 2 TO p
        ELSE
            MOVE cc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO p
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_stripslashes.
