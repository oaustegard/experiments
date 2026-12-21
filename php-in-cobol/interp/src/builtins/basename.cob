>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_basename.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sf==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 ok     BINARY-LONG.
01 end-p  BINARY-LONG.
01 st-p   BINARY-LONG.
01 blen   BINARY-LONG.
01 k      BINARY-LONG.
01 ok2    BINARY-LONG.
01 cc     PIC X.
01 cs     PIC X.
01 o      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO end-p
    *> strip trailing slashes
    PERFORM UNTIL end-p < 1
        MOVE g-heap(s-h + end-p - 1:1) TO cc
        IF cc NOT = "/" EXIT PERFORM END-IF
        SUBTRACT 1 FROM end-p
    END-PERFORM
    *> find the start of the last component
    MOVE end-p TO st-p
    PERFORM UNTIL st-p < 1
        MOVE g-heap(s-h + st-p - 1:1) TO cc
        IF cc = "/" EXIT PERFORM END-IF
        SUBTRACT 1 FROM st-p
    END-PERFORM
    COMPUTE blen = end-p - st-p
    *> optional suffix removal (only when shorter than the component)
    IF BI-ARGC >= 2
        CALL "bi_str" USING BI-CALL two-n sf
        IF sf-i > 0 AND sf-i < blen
            MOVE 1 TO ok2
            PERFORM VARYING k FROM 1 BY 1 UNTIL k > sf-i
                MOVE g-heap(s-h + st-p + blen - sf-i + k - 1:1) TO cc
                MOVE g-heap(sf-h + k - 1:1) TO cs
                IF cc NOT = cs
                    MOVE 0 TO ok2
                END-IF
            END-PERFORM
            IF ok2 = 1
                SUBTRACT sf-i FROM blen
            END-IF
        END-IF
    END-IF
    MOVE g-htop TO o
    IF blen > 0
        COMPUTE k = s-h + st-p
        MOVE T-STRING TO R-T
        MOVE k TO R-H
        MOVE blen TO R-I
    ELSE
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        MOVE 0 TO R-I
    END-IF
    GOBACK.
END PROGRAM bi_basename.
