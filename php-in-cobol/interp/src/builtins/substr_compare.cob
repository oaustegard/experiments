>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_substr_compare.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lc==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 five-n  BINARY-LONG VALUE 5.
01 ok      BINARY-LONG.
01 flag    BINARY-LONG.
01 sc-len1 BINARY-DOUBLE SIGNED.
01 sc-len2 BINARY-DOUBLE SIGNED.
01 sc-off  BINARY-DOUBLE SIGNED.
01 sc-cmp  BINARY-DOUBLE SIGNED.
01 sc-n1   BINARY-DOUBLE SIGNED.
01 sc-n2   BINARY-DOUBLE SIGNED.
01 sc-m    BINARY-DOUBLE SIGNED.
01 sc-i    BINARY-DOUBLE SIGNED.
01 sc-c1   BINARY-LONG.
01 sc-c2   BINARY-LONG.
01 sc-res  BINARY-DOUBLE SIGNED.
01 sc-done BINARY-LONG.
01 sc-ci   BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n five-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sa
    CALL "bi_str" USING BI-CALL two-n sb
    CALL "bi_int" USING BI-CALL three-n sc-off
    MOVE sa-i TO sc-len1
    MOVE sb-i TO sc-len2

    *> length (argument 4): null or absent means "to the end"
    MOVE 0 TO sc-ci
    IF BI-ARGC >= 4
        CALL "bi_arg" USING BI-CALL four-n lc
        IF lc-t NOT = T-NULL
            CALL "bi_int" USING BI-CALL four-n sc-cmp
            IF sc-cmp < 0
                CALL "rt_throw" USING "ValueError\"
                    "substr_compare(): Argument #4 ($length) must be greater than or equal to 0\"
                GOBACK
            END-IF
        ELSE
            MOVE -1 TO sc-cmp
        END-IF
    ELSE
        MOVE -1 TO sc-cmp
    END-IF

    *> offset (argument 3): negative counts from the end
    IF sc-off < 0
        ADD sc-len1 TO sc-off
        IF sc-off < 0 MOVE 0 TO sc-off END-IF
    END-IF
    IF sc-off > sc-len1
        CALL "rt_throw" USING "ValueError\"
            "substr_compare(): Argument #3 ($offset) must be contained in argument #1 ($haystack)\"
        GOBACK
    END-IF

    *> case-insensitive flag (argument 5)
    IF BI-ARGC >= 5
        CALL "bi_arg" USING BI-CALL five-n lc
        CALL "val_bool" USING lc flag
        IF flag NOT = 0 MOVE 1 TO sc-ci END-IF
    END-IF

    COMPUTE sc-n1 = sc-len1 - sc-off
    MOVE sc-len2 TO sc-n2
    IF sc-cmp < 0
        IF sc-n1 > sc-n2
            MOVE sc-n1 TO sc-cmp
        ELSE
            MOVE sc-n2 TO sc-cmp
        END-IF
    END-IF

    *> compare the first min(cmp, n1, n2) bytes; the first difference decides
    MOVE sc-n1 TO sc-m
    IF sc-n2 < sc-m MOVE sc-n2 TO sc-m END-IF
    IF sc-cmp < sc-m MOVE sc-cmp TO sc-m END-IF
    MOVE 0 TO sc-done
    MOVE 0 TO sc-res
    PERFORM VARYING sc-i FROM 1 BY 1
            UNTIL sc-i > sc-m OR sc-done = 1
        COMPUTE sc-c1 = FUNCTION ORD(g-heap(sa-h + sc-off + sc-i - 1:1)) - 1
        COMPUTE sc-c2 = FUNCTION ORD(g-heap(sb-h + sc-i - 1:1)) - 1
        IF sc-ci = 1
            IF sc-c1 >= 65 AND sc-c1 <= 90 ADD 32 TO sc-c1 END-IF
            IF sc-c2 >= 65 AND sc-c2 <= 90 ADD 32 TO sc-c2 END-IF
        END-IF
        IF sc-c1 NOT = sc-c2
            COMPUTE sc-res = sc-c1 - sc-c2
            MOVE 1 TO sc-done
        END-IF
    END-PERFORM
    IF sc-done = 0
        IF sc-n1 < sc-cmp MOVE sc-n1 TO sc-c1 ELSE MOVE sc-cmp TO sc-c1 END-IF
        IF sc-n2 < sc-cmp MOVE sc-n2 TO sc-c2 ELSE MOVE sc-cmp TO sc-c2 END-IF
        COMPUTE sc-res = sc-c1 - sc-c2
    END-IF
    *> PHP 8 returns -1, 0 or 1
    IF sc-res < 0 MOVE -1 TO sc-res
    ELSE IF sc-res > 0 MOVE 1 TO sc-res
    END-IF END-IF
    CALL "bi_ret_int" USING BI-CALL sc-res
    GOBACK.
END PROGRAM bi_substr_compare.
