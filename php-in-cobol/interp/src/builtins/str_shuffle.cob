>>SOURCE FORMAT IS FREE
*> str_shuffle(string): returns a new string with the bytes in random order.
*> The bytes are copied to the end of the heap, then Fisher-Yates shuffled there.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_shuffle.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 l     BINARY-LONG.
01 o     BINARY-LONG.
01 pi    BINARY-LONG.
01 pj    BINARY-LONG.
01 tmp   PIC X.
01 seeded BINARY-LONG VALUE 0.
01 rnd   PIC 9V9(9).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    IF l > 0
        IF seeded = 0
            MOVE 1 TO seeded
            COMPUTE rnd = FUNCTION RANDOM(FUNCTION SECONDS-PAST-MIDNIGHT)
        END-IF
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > l
            MOVE g-heap(s-h + i - 1:1) TO g-heap(g-htop + i - 1:1)
        END-PERFORM
        *> Fisher-Yates over the copied bytes
        PERFORM VARYING i FROM l BY -1 UNTIL i < 2
            COMPUTE rnd = FUNCTION RANDOM
            COMPUTE j = rnd * i + 1
            IF j > i MOVE i TO j END-IF
            COMPUTE pi = o + i - 1
            COMPUTE pj = o + j - 1
            MOVE g-heap(pi:1) TO tmp
            MOVE g-heap(pj:1) TO g-heap(pi:1)
            MOVE tmp TO g-heap(pj:1)
        END-PERFORM
        ADD l TO g-htop
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE l TO R-I
    GOBACK.
END PROGRAM bi_str_shuffle.
