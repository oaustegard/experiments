>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_chunk_split.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==dl==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
01 n     BINARY-DOUBLE SIGNED.
01 l     BINARY-LONG.
01 el    BINARY-LONG.
01 o     BINARY-LONG.
01 i     BINARY-LONG.
01 k     BINARY-LONG.
01 c     BINARY-LONG.
01 total BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 76 TO n
    IF BI-ARGC >= 2 CALL "bi_int" USING BI-CALL two-n n END-IF
    IF n < 1
        CALL "rt_throw" USING "ValueError\"
            "chunk_split(): Argument #2 ($length) must be greater than 0\"
        GOBACK
    END-IF
    MOVE 0 TO el
    IF BI-ARGC = 3
        CALL "bi_str" USING BI-CALL three-n dl
        MOVE dl-i TO el
    ELSE
        MOVE 2 TO el
    END-IF
    MOVE s-i TO l
    COMPUTE total = l + ((l + n - 1) / n) * el
    IF total > 30000000 OR g-htop + total > 200000000
        CALL "rt_fatal_msg" USING "Allowed memory size of 134217728 bytes exhausted\"
        GOBACK
    END-IF
    MOVE g-htop TO o
    MOVE 0 TO i
    PERFORM UNTIL i >= l
        MOVE n TO c
        IF l - i < n COMPUTE c = l - i END-IF
        PERFORM VARYING k FROM 0 BY 1 UNTIL k >= c
            MOVE g-heap(s-h + i + k:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-PERFORM
        IF el > 0
            IF BI-ARGC = 3
                PERFORM VARYING k FROM 0 BY 1 UNTIL k >= el
                    MOVE g-heap(dl-h + k:1) TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                END-PERFORM
            ELSE
                MOVE FUNCTION CHAR(14) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
                MOVE FUNCTION CHAR(11) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-IF
        END-IF
        ADD c TO i
    END-PERFORM
    IF l = 0 AND el > 0
        IF BI-ARGC = 3
            PERFORM VARYING k FROM 0 BY 1 UNTIL k >= el
                MOVE g-heap(dl-h + k:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        ELSE
            MOVE FUNCTION CHAR(14) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            MOVE FUNCTION CHAR(11) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-IF
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_chunk_split.
