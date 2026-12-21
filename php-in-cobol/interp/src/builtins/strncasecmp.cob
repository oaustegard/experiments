>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strncasecmp.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 two-n   BINARY-LONG VALUE 2.
01 one-n   BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 sc-len  BINARY-DOUBLE SIGNED.
01 sc-n1   BINARY-LONG.
01 sc-n2   BINARY-LONG.
01 sc-m    BINARY-LONG.
01 sc-i    BINARY-LONG.
01 sc-c1   BINARY-LONG.
01 sc-c2   BINARY-LONG.
01 sc-res  BINARY-DOUBLE SIGNED.
01 sc-done BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL three-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sa
    CALL "bi_str" USING BI-CALL two-n sb
    CALL "bi_int" USING BI-CALL three-n sc-len
    IF sc-len < 0
        CALL "rt_throw" USING "ValueError\" "strncasecmp(): Argument #3 ($length) must be greater than or equal to 0\"
        GOBACK
    END-IF
    *> effective lengths: capped by the requested length
    MOVE sa-i TO sc-n1
    IF sc-len < sc-n1
        MOVE sc-len TO sc-n1
    END-IF
    MOVE sb-i TO sc-n2
    IF sc-len < sc-n2
        MOVE sc-len TO sc-n2
    END-IF
    MOVE sc-n1 TO sc-m
    IF sc-n2 < sc-m
        MOVE sc-n2 TO sc-m
    END-IF
    *> compare ASCII-lowercased bytes; the first difference decides
    MOVE 0 TO sc-done
    MOVE 0 TO sc-res
    PERFORM VARYING sc-i FROM 1 BY 1
            UNTIL sc-i > sc-m OR sc-done = 1
        COMPUTE sc-c1 = FUNCTION ORD(g-heap(sa-h + sc-i - 1:1)) - 1
        COMPUTE sc-c2 = FUNCTION ORD(g-heap(sb-h + sc-i - 1:1)) - 1
        IF sc-c1 >= 65 AND sc-c1 <= 90
            ADD 32 TO sc-c1
        END-IF
        IF sc-c2 >= 65 AND sc-c2 <= 90
            ADD 32 TO sc-c2
        END-IF
        IF sc-c1 NOT = sc-c2
            COMPUTE sc-res = sc-c1 - sc-c2
            MOVE 1 TO sc-done
        END-IF
    END-PERFORM
    *> all compared bytes equal: the shorter operand sorts first
    IF sc-done = 0
        EVALUATE TRUE
            WHEN sc-n1 < sc-n2  MOVE -1 TO sc-res
            WHEN sc-n1 > sc-n2  MOVE 1 TO sc-res
            WHEN OTHER          MOVE 0 TO sc-res
        END-EVALUATE
    END-IF
    CALL "bi_ret_int" USING BI-CALL sc-res
    GOBACK.
END PROGRAM bi_strncasecmp.
