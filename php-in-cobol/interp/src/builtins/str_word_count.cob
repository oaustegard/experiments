>>SOURCE FORMAT IS FREE
*> str_word_count(string, format = 0, characters = null)
*> format 0: count words; 1: array of words; 2: array keyed by byte offset.
*> A word is a run of ASCII letters, ', - and the extra characters given
*> (ranges a..z allowed). A leading ' or - and a trailing - are not part of it
*> unless listed in the characters argument.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_word_count.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cl==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 oh      BINARY-LONG.
01 st      BINARY-LONG.
01 wfmt    BINARY-DOUBLE SIGNED.
01 wcnt    BINARY-DOUBLE SIGNED.
01 wslen   BINARY-DOUBLE SIGNED.
01 wp      BINARY-DOUBLE SIGNED.
01 we      BINARY-DOUBLE SIGNED.
01 wst0    BINARY-DOUBLE SIGNED.
01 wln     BINARY-LONG.
01 wj      BINARY-DOUBLE SIGNED.
01 wko     BINARY-LONG.
01 wlo     BINARY-LONG.
01 whi     BINARY-LONG.
01 wkk     BINARY-LONG.
01 wch     PIC X.
01 wcf-tab.
   05 wcf BINARY-LONG OCCURS 256.
01 wwf-tab.
   05 wwf BINARY-LONG OCCURS 256.
01 wci     BINARY-LONG.
01 kc.
   05 kc-t BINARY-LONG.
   05 kc-h BINARY-LONG.
   05 kc-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 0 TO wfmt
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n wfmt
    END-IF
    IF wfmt NOT = 0 AND wfmt NOT = 1 AND wfmt NOT = 2
        CALL "rt_throw" USING "ValueError\"
            "str_word_count(): Argument #2 ($format) must be a valid format value\"
        GOBACK
    END-IF

    *> character flags: wwf = word byte, wcf = byte given in the characters argument
    PERFORM VARYING wci FROM 1 BY 1 UNTIL wci > 256
        MOVE 0 TO wcf(wci)
        MOVE 0 TO wwf(wci)
        MOVE FUNCTION CHAR(wci) TO wch
        IF (wch >= "A" AND wch <= "Z") OR (wch >= "a" AND wch <= "z")
            OR wch = "'" OR wch = "-"
            MOVE 1 TO wwf(wci)
        END-IF
    END-PERFORM
    IF BI-ARGC >= 3
        CALL "bi_str" USING BI-CALL three-n cl
        MOVE 0 TO wj
        PERFORM UNTIL wj >= cl-i
            MOVE g-heap(cl-h + wj:1) TO wch
            MOVE FUNCTION ORD(wch) TO wlo
            IF wj + 3 < cl-i AND g-heap(cl-h + wj + 1:1) = "."
                AND g-heap(cl-h + wj + 2:1) = "."
                MOVE FUNCTION ORD(g-heap(cl-h + wj + 3:1)) TO whi
                IF whi >= wlo
                    PERFORM VARYING wkk FROM wlo BY 1 UNTIL wkk > whi
                        MOVE 1 TO wcf(wkk)
                        MOVE 1 TO wwf(wkk)
                    END-PERFORM
                    ADD 4 TO wj
                ELSE
                    MOVE 1 TO wcf(wlo)
                    MOVE 1 TO wwf(wlo)
                    ADD 1 TO wj
                END-IF
            ELSE
                MOVE 1 TO wcf(wlo)
                MOVE 1 TO wwf(wlo)
                ADD 1 TO wj
            END-IF
        END-PERFORM
    END-IF

    MOVE 0 TO wcnt
    IF wfmt NOT = 0
        CALL "arr_alloc" USING oh
    END-IF
    MOVE s-i TO wslen
    MOVE 0 TO wp
    MOVE wslen TO we
    IF wslen > 0
        *> a leading ' or - is not part of a word unless listed in the characters
        MOVE g-heap(s-h:1) TO wch
        MOVE FUNCTION ORD(wch) TO wko
        IF (wch = "'" OR wch = "-") AND wcf(wko) = 0
            MOVE 1 TO wp
        END-IF
        *> a trailing - is not part of a word unless listed in the characters
        MOVE g-heap(s-h + wslen - 1:1) TO wch
        MOVE FUNCTION ORD(wch) TO wko
        IF wch = "-" AND wcf(wko) = 0
            SUBTRACT 1 FROM we
        END-IF
    END-IF

    PERFORM UNTIL wp >= we
        MOVE wp TO wst0
        PERFORM UNTIL wp >= we
            MOVE g-heap(s-h + wp:1) TO wch
            MOVE FUNCTION ORD(wch) TO wko
            IF wwf(wko) = 1
                ADD 1 TO wp
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
        IF wp > wst0
            IF wfmt = 0
                ADD 1 TO wcnt
            ELSE
                COMPUTE wln = wp - wst0
                CALL "str_make" USING g-heap(s-h + wst0:wln) wln cv
                IF wfmt = 1
                    CALL "arr_append" USING oh cv st
                ELSE
                    MOVE T-INT TO kc-t
                    MOVE 0 TO kc-h
                    MOVE wst0 TO kc-i
                    CALL "arr_set" USING oh kc cv
                END-IF
            END-IF
        END-IF
        ADD 1 TO wp
    END-PERFORM

    IF wfmt = 0
        CALL "bi_ret_int" USING BI-CALL wcnt
    ELSE
        MOVE T-ARRAY TO R-T
        MOVE oh TO R-H
        MOVE 0 TO R-I
    END-IF
    GOBACK.
END PROGRAM bi_str_word_count.
