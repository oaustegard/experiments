>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_decrement.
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
01 brw    BINARY-LONG.
01 drop1  BINARY-LONG.
01 cc     PIC X.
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
            "str_decrement(): Argument #1 ($string) cannot be empty\"
        GOBACK
    END-IF
    *> copy the source to a fresh area of the heap, then decrement it in place
    MOVE g-htop TO o
    COMPUTE g-htop = o + src-n
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > src-n
        MOVE g-heap(src-b + p - 1:1) TO g-heap(o + p - 1:1)
    END-PERFORM
    *> borrow from the right; a non-alphanumeric character stops it
    MOVE 1 TO brw
    MOVE 0 TO drop1
    PERFORM VARYING p FROM src-n BY -1 UNTIL p < 1 OR brw = 0
        MOVE g-heap(o + p - 1:1) TO cc
        IF p = 1 AND brw = 1 AND src-n > 1
            *> the first character is removed when the borrow reaches it
            *> and it wrapped ("a" "A" "0") or was a "1" that became "0"
            IF cc = "1" OR cc = "a" OR cc = "A" OR cc = "0"
                MOVE 1 TO drop1
            END-IF
        END-IF
        EVALUATE TRUE
            WHEN cc = "a"
                MOVE "z" TO cc
            WHEN cc = "A"
                MOVE "Z" TO cc
            WHEN cc = "0"
                MOVE "9" TO cc
            WHEN (cc >= "b" AND cc <= "z") OR (cc >= "B" AND cc <= "Z")
                    OR (cc >= "1" AND cc <= "9")
                MOVE FUNCTION CHAR(FUNCTION ORD(cc) - 1) TO cc
                MOVE 0 TO brw
            WHEN OTHER
                MOVE 0 TO brw
        END-EVALUATE
        MOVE cc TO g-heap(o + p - 1:1)
    END-PERFORM
    IF drop1 = 1
        COMPUTE g-htop = o + src-n
        MOVE src-n TO R-I
        SUBTRACT 1 FROM R-I
        ADD 1 TO o
    ELSE
        COMPUTE g-htop = o + src-n
        MOVE src-n TO R-I
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    GOBACK.
END PROGRAM bi_str_decrement.
