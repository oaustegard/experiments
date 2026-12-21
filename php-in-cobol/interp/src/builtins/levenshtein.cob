>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_levenshtein.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 two-n   BINARY-LONG VALUE 2.
01 five-n  BINARY-LONG VALUE 5.
01 one-n   BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 lv-ins  BINARY-DOUBLE SIGNED.
01 lv-rep  BINARY-DOUBLE SIGNED.
01 lv-del  BINARY-DOUBLE SIGNED.
01 lv-n1   BINARY-LONG.
01 lv-n2   BINARY-LONG.
01 lv-i    BINARY-LONG.
01 lv-j    BINARY-LONG.
01 lv-c0   BINARY-DOUBLE SIGNED.
01 lv-c1   BINARY-DOUBLE SIGNED.
01 lv-c2   BINARY-DOUBLE SIGNED.
01 lv-prev-tab.
   05 lv-prev BINARY-DOUBLE SIGNED OCCURS 65537.
01 lv-cur-tab.
   05 lv-cur  BINARY-DOUBLE SIGNED OCCURS 65537.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n five-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sa
    CALL "bi_str" USING BI-CALL two-n sb
    MOVE 1 TO lv-ins
    MOVE 1 TO lv-rep
    MOVE 1 TO lv-del
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n lv-ins
    END-IF
    IF BI-ARGC >= 4
        CALL "bi_int" USING BI-CALL four-n lv-rep
    END-IF
    IF BI-ARGC >= 5
        CALL "bi_int" USING BI-CALL five-n lv-del
    END-IF
    MOVE sa-i TO lv-n1
    MOVE sb-i TO lv-n2
    IF lv-n1 > 65535 OR lv-n2 > 65535
        CALL "unsupported" USING "levenshtein on strings longer than 65535 bytes\"
        GOBACK
    END-IF
    *> one row of the edit-distance table, kept in lv-prev
    PERFORM VARYING lv-j FROM 0 BY 1 UNTIL lv-j > lv-n2
        COMPUTE lv-prev(lv-j + 1) = lv-j * lv-ins
    END-PERFORM
    PERFORM VARYING lv-i FROM 1 BY 1 UNTIL lv-i > lv-n1
        COMPUTE lv-cur(1) = lv-prev(1) + lv-del
        PERFORM VARYING lv-j FROM 1 BY 1 UNTIL lv-j > lv-n2
            IF g-heap(sa-h + lv-i - 1:1) = g-heap(sb-h + lv-j - 1:1)
                MOVE lv-prev(lv-j) TO lv-c0
            ELSE
                COMPUTE lv-c0 = lv-prev(lv-j) + lv-rep
            END-IF
            COMPUTE lv-c1 = lv-prev(lv-j + 1) + lv-del
            IF lv-c1 < lv-c0
                MOVE lv-c1 TO lv-c0
            END-IF
            COMPUTE lv-c2 = lv-cur(lv-j) + lv-ins
            IF lv-c2 < lv-c0
                MOVE lv-c2 TO lv-c0
            END-IF
            MOVE lv-c0 TO lv-cur(lv-j + 1)
        END-PERFORM
        PERFORM VARYING lv-j FROM 1 BY 1 UNTIL lv-j > lv-n2 + 1
            MOVE lv-cur(lv-j) TO lv-prev(lv-j)
        END-PERFORM
    END-PERFORM
    CALL "bi_ret_int" USING BI-CALL lv-prev(lv-n2 + 1)
    GOBACK.
END PROGRAM bi_levenshtein.
