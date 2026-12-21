>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_wordwrap.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==dl==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
01 ok    BINARY-LONG.
01 flag  BINARY-LONG.
01 has-dl BINARY-LONG VALUE 0.
01 cut-f BINARY-LONG VALUE 0.
01 fast  BINARY-LONG.
01 mt    BINARY-LONG.
01 width BINARY-DOUBLE SIGNED.
01 len   BINARY-DOUBLE SIGNED.
01 blen  BINARY-DOUBLE SIGNED.
01 total BINARY-DOUBLE SIGNED.
01 cur   BINARY-DOUBLE SIGNED.
01 laststart BINARY-DOUBLE SIGNED.
01 lastspace BINARY-DOUBLE SIGNED.
01 ca    BINARY-DOUBLE SIGNED.
01 cn    BINARY-DOUBLE SIGNED.
01 k     BINARY-DOUBLE SIGNED.
01 mk    BINARY-DOUBLE SIGNED.
01 o     BINARY-LONG.
01 bc    PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 75 TO width
    IF BI-ARGC >= 2 CALL "bi_int" USING BI-CALL two-n width END-IF
    IF BI-ARGC >= 3
        CALL "bi_str" USING BI-CALL three-n dl
        MOVE 1 TO has-dl
        IF dl-i = 0
            CALL "rt_throw" USING "ValueError\"
                "wordwrap(): Argument #3 ($break) cannot be empty\"
            GOBACK
        END-IF
    END-IF
    IF BI-ARGC >= 4
        CALL "bi_arg" USING BI-CALL four-n fv
        CALL "val_bool" USING fv flag
        MOVE flag TO cut-f
    END-IF
    IF cut-f = 1 AND width = 0
        CALL "rt_throw" USING "ValueError\"
            "wordwrap(): Argument #4 ($cut_long_words) cannot be true when argument #2 ($width) is 0\"
        GOBACK
    END-IF
    IF has-dl = 1
        MOVE dl-i TO blen
        MOVE g-heap(dl-h:1) TO bc
    ELSE
        MOVE 1 TO blen
        MOVE FUNCTION CHAR(11) TO bc
    END-IF
    MOVE s-i TO len
    COMPUTE total = (len + 1) * (blen + 1) + blen + 1
    IF total > 30000000 OR g-htop + total > 200000000
        CALL "rt_fatal_msg" USING "Allowed memory size of 134217728 bytes exhausted\"
        GOBACK
    END-IF
    MOVE g-htop TO o
    IF blen = 1 AND cut-f = 0
        MOVE 1 TO fast
    ELSE
        MOVE 0 TO fast
    END-IF
    MOVE 0 TO laststart
    MOVE 0 TO lastspace
    PERFORM VARYING cur FROM 0 BY 1 UNTIL cur >= len
        PERFORM CHECK-BREAK
        EVALUATE TRUE
            WHEN mt = 1
                COMPUTE cn = cur - laststart + blen
                MOVE laststart TO ca
                PERFORM COPY-TEXT
                COMPUTE cur = cur + blen - 1
                COMPUTE laststart = cur + 1
                MOVE laststart TO lastspace
            WHEN g-heap(s-h + cur:1) = " "
                IF cur - laststart >= width
                    COMPUTE cn = cur - laststart
                    MOVE laststart TO ca
                    PERFORM COPY-TEXT
                    PERFORM EMIT-BREAK
                    COMPUTE laststart = cur + 1
                END-IF
                MOVE cur TO lastspace
            WHEN cur - laststart >= width AND cut-f = 1
                    AND laststart >= lastspace
                COMPUTE cn = cur - laststart
                MOVE laststart TO ca
                PERFORM COPY-TEXT
                PERFORM EMIT-BREAK
                MOVE cur TO laststart
                MOVE cur TO lastspace
            WHEN cur - laststart >= width AND laststart < lastspace
                COMPUTE cn = lastspace - laststart
                MOVE laststart TO ca
                PERFORM COPY-TEXT
                PERFORM EMIT-BREAK
                COMPUTE laststart = lastspace + 1
                MOVE laststart TO lastspace
        END-EVALUATE
    END-PERFORM
    IF laststart < len
        COMPUTE cn = len - laststart
        MOVE laststart TO ca
        PERFORM COPY-TEXT
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

*> mt = 1 when a break string starts at cur (fast path: no room check)
CHECK-BREAK.
    MOVE 0 TO mt
    IF g-heap(s-h + cur:1) = bc
        IF fast = 1 OR cur + blen < len
            MOVE 1 TO mt
            IF has-dl = 1
                PERFORM VARYING mk FROM 0 BY 1 UNTIL mk >= blen
                    IF g-heap(s-h + cur + mk:1) NOT = g-heap(dl-h + mk:1)
                        MOVE 0 TO mt
                    END-IF
                END-PERFORM
            END-IF
        END-IF
    END-IF.

*> copy cn bytes of the source starting at ca to the output
COPY-TEXT.
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= cn
        MOVE g-heap(s-h + ca + k:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM.

*> append the break string
EMIT-BREAK.
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= blen
        IF has-dl = 1
            MOVE g-heap(dl-h + k:1) TO g-heap(g-htop:1)
        ELSE
            MOVE FUNCTION CHAR(11) TO g-heap(g-htop:1)
        END-IF
        ADD 1 TO g-htop
    END-PERFORM.
END PROGRAM bi_wordwrap.
