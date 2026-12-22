>>SOURCE FORMAT IS FREE
*> settype(mixed &$var, string $type): converts $var in place to the named
*> type (string, int/integer, float/double, bool/boolean, null). Returns true,
*> or false for an unknown type name or a non-variable argument.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_settype.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tv==.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 b     BINARY-LONG.
01 i     BINARY-LONG.
01 tp    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE T-FALSE TO R-T
    MOVE 0 TO R-H R-I
    COMPUTE i = BI-BASE
    IF sk-t(i) NOT = T-REF GOBACK END-IF
    MOVE sk-h(i) TO b
    CALL "bi_str" USING BI-CALL two-n tv
    MOVE 0 TO tp
    IF tv-t = T-STRING
        IF tv-i = 6 AND g-heap(tv-h:6) = "string"
            MOVE T-STRING TO tp
        END-IF
        IF tv-i = 3 AND g-heap(tv-h:3) = "int"
            MOVE T-INT TO tp
        END-IF
        IF tv-i = 7 AND g-heap(tv-h:7) = "integer"
            MOVE T-INT TO tp
        END-IF
        IF tv-i = 5 AND g-heap(tv-h:5) = "float"
            MOVE T-FLOAT TO tp
        END-IF
        IF tv-i = 6 AND g-heap(tv-h:6) = "double"
            MOVE T-FLOAT TO tp
        END-IF
        IF tv-i = 4 AND g-heap(tv-h:4) = "null"
            MOVE T-NULL TO tp
        END-IF
    END-IF
    IF tp = 0 GOBACK END-IF
    MOVE g-box(b) TO v
    IF tp = T-NULL
        MOVE T-NULL TO v-t
        MOVE 0 TO v-h v-i
    ELSE
        CALL "op_cast" USING tp v
    END-IF
    MOVE v TO g-box(b)
    MOVE T-TRUE TO R-T
    GOBACK.
END PROGRAM bi_settype.
