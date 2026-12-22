>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_highlight_string.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pc==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 flag  BINARY-LONG VALUE 0.
01 i     BINARY-LONG.
01 o     BINARY-LONG.
01 base  BINARY-LONG.
01 k     BINARY-LONG.
01 src-b BINARY-LONG.
01 src-n BINARY-LONG.
01 cc    PIC X.
01 pre-txt PIC X(80).
01 pre-len BINARY-LONG.
01 post-txt PIC X(40).
01 post-len BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 0 TO flag
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n pc
        IF pc-t NOT = T-NULL
            CALL "val_bool" USING pc flag
        END-IF
    END-IF
    MOVE '<pre><code style="color: #000000"><span style="color: #0000BB">'
        TO pre-txt
    MOVE 63 TO pre-len
    MOVE '</span></code></pre>' TO post-txt
    MOVE 20 TO post-len
    MOVE g-htop TO base
    MOVE s-h TO src-b
    MOVE s-i TO src-n
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > pre-len
        MOVE pre-txt(i:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > src-n
        MOVE g-heap(src-b + i - 1:1) TO cc
        EVALUATE cc
            WHEN '&'
                MOVE '&amp;' TO pre-txt(1:5)
                PERFORM VARYING k FROM 1 BY 1 UNTIL k > 5
                    MOVE pre-txt(k:1) TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                END-PERFORM
            WHEN '<'
                MOVE '&lt;' TO pre-txt(1:4)
                PERFORM VARYING k FROM 1 BY 1 UNTIL k > 4
                    MOVE pre-txt(k:1) TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                END-PERFORM
            WHEN '>'
                MOVE '&gt;' TO pre-txt(1:4)
                PERFORM VARYING k FROM 1 BY 1 UNTIL k > 4
                    MOVE pre-txt(k:1) TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                END-PERFORM
            WHEN OTHER
                MOVE cc TO g-heap(g-htop:1)
                ADD 1 TO g-htop
        END-EVALUATE
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > post-len
        MOVE post-txt(i:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    IF flag = 0
        *> not returned: echo the markup, the function returns true
        COMPUTE k = g-htop - base
        CALL "out_bytes" USING g-heap(base:k) k
        MOVE T-TRUE TO R-T
        GOBACK
    END-IF
    MOVE T-STRING TO R-T
    MOVE base TO R-H
    COMPUTE R-I = g-htop - base
    GOBACK.
END PROGRAM bi_highlight_string.
