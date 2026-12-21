>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_addcslashes.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cl==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok     BINARY-LONG.
01 p      BINARY-LONG.
01 i      BINARY-LONG.
01 k      BINARY-LONG.
01 lo     BINARY-LONG.
01 hi     BINARY-LONG.
01 o      BINARY-LONG.
01 src-b  BINARY-LONG.
01 src-n  BINARY-LONG.
01 rng    BINARY-LONG.
01 v      BINARY-LONG.
01 d1     BINARY-LONG.
01 d2     BINARY-LONG.
01 d3     BINARY-LONG.
01 rem    BINARY-LONG.
01 dig    PIC 9.
01 cc     PIC X.
01 cc2    PIC X.
01 msg    PIC X(160).
01 mask-tab.
   05 mask OCCURS 256 TIMES BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL two-n cl
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-h TO src-b
    MOVE s-i TO src-n
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > 256
        MOVE 0 TO mask(k)
    END-PERFORM
    *> build the character mask from the charlist, with a..b ranges
    MOVE 1 TO i
    PERFORM UNTIL i > cl-i
        MOVE g-heap(cl-h + i - 1:1) TO cc
        MOVE 0 TO rng
        IF i + 3 <= cl-i
            IF g-heap(cl-h + i:1) = "." AND g-heap(cl-h + i + 1:1) = "."
                MOVE 1 TO rng
            END-IF
        END-IF
        IF rng = 1
            MOVE g-heap(cl-h + i + 2:1) TO cc2
            IF FUNCTION ORD(cc2) < FUNCTION ORD(cc)
                MOVE SPACES TO msg
                STRING "addcslashes(): Invalid '..'-range, '..'-range needs to be incrementing\" DELIMITED BY SIZE INTO msg
                CALL "rt_warn" USING msg
                MOVE 1 TO mask(FUNCTION ORD(cc))
                ADD 1 TO i
            ELSE
                MOVE FUNCTION ORD(cc) TO lo
                MOVE FUNCTION ORD(cc2) TO hi
                PERFORM VARYING k FROM lo BY 1 UNTIL k > hi
                    MOVE 1 TO mask(k)
                END-PERFORM
                ADD 4 TO i
            END-IF
        ELSE
            MOVE 1 TO mask(FUNCTION ORD(cc))
            ADD 1 TO i
        END-IF
    END-PERFORM
    MOVE g-htop TO o
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > src-n
        MOVE g-heap(src-b + p - 1:1) TO cc
        IF mask(FUNCTION ORD(cc)) = 0
            MOVE cc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        ELSE
            COMPUTE v = FUNCTION ORD(cc) - 1
            MOVE "\" TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            EVALUATE v
                WHEN 7  MOVE "a" TO g-heap(g-htop:1)
                WHEN 8  MOVE "b" TO g-heap(g-htop:1)
                WHEN 9  MOVE "t" TO g-heap(g-htop:1)
                WHEN 10 MOVE "n" TO g-heap(g-htop:1)
                WHEN 11 MOVE "v" TO g-heap(g-htop:1)
                WHEN 12 MOVE "f" TO g-heap(g-htop:1)
                WHEN 13 MOVE "r" TO g-heap(g-htop:1)
                WHEN OTHER
                    IF v < 32 OR v > 126
                        DIVIDE v BY 64 GIVING d1
                        COMPUTE rem = v - d1 * 64
                        DIVIDE rem BY 8 GIVING d2
                        COMPUTE d3 = rem - d2 * 8
                        MOVE d1 TO dig
                        MOVE dig TO g-heap(g-htop:1)
                        ADD 1 TO g-htop
                        MOVE d2 TO dig
                        MOVE dig TO g-heap(g-htop:1)
                        ADD 1 TO g-htop
                        MOVE d3 TO dig
                        MOVE dig TO g-heap(g-htop:1)
                    ELSE
                        MOVE cc TO g-heap(g-htop:1)
                    END-IF
            END-EVALUATE
            ADD 1 TO g-htop
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_addcslashes.
