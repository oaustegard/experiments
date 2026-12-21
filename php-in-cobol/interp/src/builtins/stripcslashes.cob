>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_stripcslashes.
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
01 n      BINARY-LONG.
01 v      BINARY-LONG.
01 dv     BINARY-LONG.
01 cnt    BINARY-LONG.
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
        IF cc NOT = x"5C"
            MOVE cc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO p
        ELSE
            IF p >= src-n
                *> a trailing backslash is dropped
                ADD 1 TO p
            ELSE
                MOVE g-heap(src-b + p:1) TO nx
                ADD 2 TO p
                EVALUATE nx
                    WHEN "a" MOVE 7 TO v
                    WHEN "b" MOVE 8 TO v
                    WHEN "t" MOVE 9 TO v
                    WHEN "n" MOVE 10 TO v
                    WHEN "v" MOVE 11 TO v
                    WHEN "f" MOVE 12 TO v
                    WHEN "r" MOVE 13 TO v
                    WHEN "x"
                        *> \x followed by 1 or 2 hex digits
                        IF p <= src-n AND ((g-heap(src-b + p - 1:1) >= "0" AND g-heap(src-b + p - 1:1) <= "9")
                           OR (g-heap(src-b + p - 1:1) >= "a" AND g-heap(src-b + p - 1:1) <= "f")
                           OR (g-heap(src-b + p - 1:1) >= "A" AND g-heap(src-b + p - 1:1) <= "F"))
                            MOVE 0 TO v
                            MOVE 0 TO cnt
                            PERFORM UNTIL cnt = 2 OR p > src-n
                                MOVE g-heap(src-b + p - 1:1) TO cc
                                IF cc >= "0" AND cc <= "9"
                                    COMPUTE dv = FUNCTION ORD(cc) - 49
                                ELSE
                                    IF cc >= "a" AND cc <= "f"
                                        COMPUTE dv = FUNCTION ORD(cc) - 98 + 10
                                    ELSE
                                        IF cc >= "A" AND cc <= "F"
                                            COMPUTE dv = FUNCTION ORD(cc) - 66 + 10
                                        ELSE
                                            EXIT PERFORM
                                        END-IF
                                    END-IF
                                END-IF
                                COMPUTE v = v * 16 + dv
                                ADD 1 TO p
                                ADD 1 TO cnt
                            END-PERFORM
                        ELSE
                            COMPUTE v = FUNCTION ORD("x") - 1
                        END-IF
                    WHEN "0" THRU "7"
                        *> octal: up to 3 digits, the first one already read
                        COMPUTE v = FUNCTION ORD(nx) - 49
                        MOVE 1 TO cnt
                        PERFORM UNTIL cnt = 3 OR p > src-n
                            MOVE g-heap(src-b + p - 1:1) TO cc
                            IF cc < "0" OR cc > "7"
                                EXIT PERFORM
                            END-IF
                            COMPUTE v = v * 8 + FUNCTION ORD(cc) - 49
                            ADD 1 TO p
                            ADD 1 TO cnt
                        END-PERFORM
                        COMPUTE v = FUNCTION MOD(v, 256)
                    WHEN OTHER
                        COMPUTE v = FUNCTION ORD(nx) - 1
                END-EVALUATE
                MOVE FUNCTION CHAR(v + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-IF
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_stripcslashes.
