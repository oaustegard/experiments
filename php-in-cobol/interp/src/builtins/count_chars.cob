>>SOURCE FORMAT IS FREE
*> count_chars(string, cmode): byte counts of a string.
*> cmode 0: array of all 256 byte values => count
*> cmode 1: as 0 but only bytes with count > 0
*> cmode 2: as 0 but only bytes with count = 0
*> cmode 3: string of the distinct bytes, ascending
*> cmode 4: string of the bytes that do not occur, ascending
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_count_chars.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 l       BINARY-LONG.
01 o       BINARY-LONG.
01 cmode    BINARY-DOUBLE SIGNED.
01 i       BINARY-LONG.
01 b       BINARY-LONG.
01 n       BINARY-LONG.
01 cnt-tab.
   05 cnt  BINARY-LONG OCCURS 256 TIMES.
01 oh      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> cmode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_int" USING BI-CALL two-n cmode
    IF cmode < 0 OR cmode > 4
        CALL "rt_throw" USING "ValueError\" "count_chars(): Argument #2 ($mode) must be between 0 and 4 (inclusive)\"
        GOBACK
    END-IF
    MOVE s-i TO l
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 256
        MOVE 0 TO cnt(i)
    END-PERFORM
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > l
        COMPUTE b = FUNCTION ORD(g-heap(s-h + i - 1:1))
        ADD 1 TO cnt(b)
    END-PERFORM

    IF cmode = 3 OR cmode = 4
        MOVE g-htop TO o
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > 256
            IF (cmode = 3 AND cnt(i) > 0) OR (cmode = 4 AND cnt(i) = 0)
                MOVE FUNCTION CHAR(i) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-IF
        END-PERFORM
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        COMPUTE R-I = g-htop - o
        GOBACK
    END-IF

    CALL "arr_alloc" USING oh
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > 256
        IF cmode = 0
            OR (cmode = 1 AND cnt(i) > 0)
            OR (cmode = 2 AND cnt(i) = 0)
            MOVE T-INT TO kc-t
            MOVE 0 TO kc-h
            COMPUTE kc-i = i - 1
            MOVE T-INT TO vc-t
            MOVE 0 TO vc-h
            MOVE cnt(i) TO vc-i
            CALL "arr_set" USING oh kc vc
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    GOBACK.
END PROGRAM bi_count_chars.
