>>SOURCE FORMAT IS FREE
*> mb_str_split(string [, length, encoding])
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mb_str_split.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 enc-n BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 ln BINARY-DOUBLE SIGNED.
01 h  BINARY-LONG.
01 st BINARY-LONG.
01 i  BINARY-LONG.
01 start-o BINARY-LONG.
01 cnt BINARY-DOUBLE SIGNED.
01 bx PIC X.
01 b  REDEFINES bx BINARY-CHAR UNSIGNED.

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    IF BI-ARGC >= 3
        MOVE 3 TO enc-n
        CALL "mb_enc" USING BI-CALL enc-n ok
        IF ok = 0 GOBACK END-IF
    END-IF
    MOVE 1 TO ln
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n ln
    END-IF
    IF ln < 1
        CALL "rt_throw" USING "ValueError\" "mb_str_split(): Argument #2 ($length) must be greater than 0\"
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    MOVE 0 TO start-o cnt
    MOVE T-STRING TO v-t
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= s-i
        MOVE g-heap(s-h + i:1) TO bx
        IF b < 128 OR b > 191
            IF cnt = ln
                PERFORM ADD-PIECE
                MOVE 0 TO cnt
            END-IF
            ADD 1 TO cnt
        END-IF
    END-PERFORM
    IF s-i > 0 PERFORM ADD-PIECE END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    MOVE 0 TO R-I
    GOBACK.

ADD-PIECE.
    COMPUTE v-h = s-h + start-o
    COMPUTE v-i = i - start-o
    CALL "arr_append" USING h v st
    MOVE i TO start-o.
END PROGRAM bi_mb_str_split.
