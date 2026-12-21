>>SOURCE FORMAT IS FREE
*> hex2bin(string): decodes a hexadecimal string. Odd length or a non-hex
*> character gives a warning and false.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_hex2bin.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok     BINARY-LONG.
01 i      BINARY-LONG.
01 k      BINARY-LONG.
01 l      BINARY-LONG.
01 n      BINARY-LONG.
01 o      BINARY-LONG.
01 p      BINARY-LONG.
01 bad    BINARY-LONG.
01 hv     BINARY-LONG.
01 lv     BINARY-LONG.
01 dv     BINARY-LONG.
01 cc     PIC X.
01 msg    PIC X(160).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    IF FUNCTION MOD(l, 2) NOT = 0
        MOVE SPACES TO msg
        STRING "hex2bin(): Hexadecimal input string must have an even length\" DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    *> validate every character
    MOVE 0 TO bad
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l OR bad = 1
        MOVE g-heap(s-h + i - 1:1) TO cc
        IF NOT ((cc >= "0" AND cc <= "9") OR (cc >= "a" AND cc <= "f")
                OR (cc >= "A" AND cc <= "F"))
            MOVE 1 TO bad
        END-IF
    END-PERFORM
    IF bad = 1
        MOVE SPACES TO msg
        STRING "hex2bin(): Input string must be hexadecimal string\" DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    COMPUTE n = l / 2
    MOVE g-htop TO o
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= n
        COMPUTE p = s-h + 2 * k
        MOVE g-heap(p:1) TO cc
        PERFORM DIGIT-VALUE
        MOVE dv TO hv
        MOVE g-heap(p + 1:1) TO cc
        PERFORM DIGIT-VALUE
        MOVE dv TO lv
        COMPUTE dv = hv * 16 + lv
        MOVE FUNCTION CHAR(dv + 1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE n TO R-I
    GOBACK.

*> value of the hex digit in cc, into dv
DIGIT-VALUE.
    EVALUATE TRUE
        WHEN cc >= "0" AND cc <= "9"
            COMPUTE dv = FUNCTION ORD(cc) - FUNCTION ORD("0")
        WHEN cc >= "a" AND cc <= "f"
            COMPUTE dv = FUNCTION ORD(cc) - FUNCTION ORD("a") + 10
        WHEN OTHER
            COMPUTE dv = FUNCTION ORD(cc) - FUNCTION ORD("A") + 10
    END-EVALUATE.

END PROGRAM bi_hex2bin.
