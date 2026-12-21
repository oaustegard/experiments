>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_base64_decode.
*> base64_decode(string, strict = false), following PHP's decoder:
*> non-strict skips every byte outside the alphabet; strict rejects them,
*> rejects data after padding, a dangling single character, and bad padding.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
01 one-n    BINARY-LONG VALUE 1.
01 two-n    BINARY-LONG VALUE 2.
01 ok       BINARY-LONG.
01 strict-f BINARY-LONG.
01 zero-f   BINARY-LONG VALUE 0.
01 i        BINARY-LONG.
01 l        BINARY-LONG.
01 o        BINARY-LONG.
01 c        BINARY-LONG.
01 v        BINARY-LONG.
01 kind     BINARY-LONG.
01 j        BINARY-LONG.
01 k        BINARY-LONG.
01 cur      BINARY-LONG.
01 pad      BINARY-LONG.
01 fail     BINARY-LONG.
01 q        BINARY-LONG.
01 r        BINARY-LONG.
01 t        BINARY-LONG.
01 hi       BINARY-LONG.
01 lo       BINARY-LONG.
01 bytev    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO strict-f
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n sv
        CALL "val_bool" USING sv strict-f
    END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    MOVE 0 TO j
    MOVE 0 TO k
    MOVE 0 TO cur
    MOVE 0 TO pad
    MOVE 0 TO fail
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l OR fail = 1
        COMPUTE c = FUNCTION ORD(g-heap(s-h + i - 1:1)) - 1
        MOVE 0 TO kind
        MOVE 0 TO v
        EVALUATE TRUE
            WHEN c = 61
                MOVE 3 TO kind
            WHEN c = 9 OR c = 10 OR c = 13 OR c = 32
                MOVE 1 TO kind
            WHEN c >= 65 AND c <= 90
                COMPUTE v = c - 65
            WHEN c >= 97 AND c <= 122
                COMPUTE v = c - 71
            WHEN c >= 48 AND c <= 57
                COMPUTE v = c + 4
            WHEN c = 43
                MOVE 62 TO v
            WHEN c = 47
                MOVE 63 TO v
            WHEN OTHER
                MOVE 2 TO kind
        END-EVALUATE
        EVALUATE TRUE
            WHEN kind = 3
                ADD 1 TO pad
            WHEN kind = 1
                CONTINUE
            WHEN kind = 2
                IF strict-f = 1 MOVE 1 TO fail END-IF
            WHEN strict-f = 1 AND pad > 0
                MOVE 1 TO fail
            WHEN OTHER
                DIVIDE k BY 4 GIVING q REMAINDER r
                EVALUATE r
                    WHEN 0
                        COMPUTE cur = v * 4
                    WHEN 1
                        DIVIDE v BY 16 GIVING hi REMAINDER lo
                        COMPUTE bytev = cur + hi
                        MOVE FUNCTION CHAR(bytev + 1) TO g-heap(o + j:1)
                        ADD 1 TO j
                        COMPUTE cur = lo * 16
                    WHEN 2
                        DIVIDE v BY 4 GIVING hi REMAINDER lo
                        COMPUTE bytev = cur + hi
                        MOVE FUNCTION CHAR(bytev + 1) TO g-heap(o + j:1)
                        ADD 1 TO j
                        COMPUTE cur = lo * 64
                    WHEN 3
                        COMPUTE bytev = cur + v
                        MOVE FUNCTION CHAR(bytev + 1) TO g-heap(o + j:1)
                        ADD 1 TO j
                        MOVE 0 TO cur
                END-EVALUATE
                ADD 1 TO k
        END-EVALUATE
    END-PERFORM
    IF fail = 0 AND strict-f = 1
        DIVIDE k BY 4 GIVING q REMAINDER r
        IF r = 1 MOVE 1 TO fail END-IF
        IF pad > 0
            COMPUTE t = k + pad
            DIVIDE t BY 4 GIVING q REMAINDER r
            IF pad > 2 OR r NOT = 0 MOVE 1 TO fail END-IF
        END-IF
    END-IF
    IF fail = 1
        CALL "bi_ret_bool" USING BI-CALL zero-f
        GOBACK
    END-IF
    ADD j TO g-htop
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE j TO R-I
    GOBACK.
END PROGRAM bi_base64_decode.
