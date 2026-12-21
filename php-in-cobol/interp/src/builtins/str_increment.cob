>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_increment.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n  BINARY-LONG VALUE 1.
01 ok     BINARY-LONG.
01 p      BINARY-LONG.
01 o      BINARY-LONG.
01 src-b  BINARY-LONG.
01 src-n  BINARY-LONG.
01 carry  BINARY-LONG.
01 bad    BINARY-LONG.
01 cc     PIC X.
01 pre    PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-h TO src-b
    MOVE s-i TO src-n
    IF src-n = 0
        CALL "rt_throw" USING "ValueError\"
            "str_increment(): Argument #1 ($string) cannot be empty\"
        GOBACK
    END-IF
    MOVE 0 TO bad
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > src-n
        MOVE g-heap(src-b + p - 1:1) TO cc
        IF NOT ((cc >= "0" AND cc <= "9") OR (cc >= "a" AND cc <= "z")
                OR (cc >= "A" AND cc <= "Z"))
            MOVE 1 TO bad
        END-IF
    END-PERFORM
    IF bad = 1
        CALL "rt_throw" USING "ValueError\"
            "str_increment(): Argument #1 ($string) must be composed only of alphanumeric ASCII characters\"
        GOBACK
    END-IF
    *> copy the source to a fresh area of the heap, then increment it in place
    MOVE g-htop TO o
    COMPUTE g-htop = o + src-n + 1
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > src-n
        MOVE g-heap(src-b + p - 1:1) TO g-heap(o + p - 1:1)
    END-PERFORM
    MOVE g-heap(src-b:1) TO pre
    MOVE 1 TO carry
    PERFORM VARYING p FROM src-n BY -1 UNTIL p < 1 OR carry = 0
        MOVE g-heap(o + p - 1:1) TO cc
        EVALUATE TRUE
            WHEN cc = "z"
                MOVE "a" TO cc
            WHEN cc = "Z"
                MOVE "A" TO cc
            WHEN cc = "9"
                MOVE "0" TO cc
            WHEN OTHER
                MOVE FUNCTION CHAR(FUNCTION ORD(cc) + 1) TO cc
                MOVE 0 TO carry
        END-EVALUATE
        MOVE cc TO g-heap(o + p - 1:1)
    END-PERFORM
    IF carry = 1
        *> carried out of the first character: prepend its successor digit/letter
        EVALUATE pre
            WHEN "z" MOVE "a" TO pre
            WHEN "Z" MOVE "A" TO pre
            WHEN OTHER MOVE "1" TO pre
        END-EVALUATE
        PERFORM VARYING p FROM src-n BY -1 UNTIL p < 1
            MOVE g-heap(o + p - 1:1) TO g-heap(o + p:1)
        END-PERFORM
        MOVE pre TO g-heap(o:1)
        COMPUTE g-htop = o + src-n + 1
        COMPUTE R-I = src-n + 1
    ELSE
        COMPUTE g-htop = o + src-n
        MOVE src-n TO R-I
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    GOBACK.
END PROGRAM bi_str_increment.
