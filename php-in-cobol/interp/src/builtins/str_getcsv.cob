>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_getcsv.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sep==.
COPY "cell.cpy" REPLACING ==:X:== BY ==enc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==esc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==piece==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 ap      BINARY-LONG.
01 k       BINARY-LONG.
01 t       BINARY-LONG.
01 nlen    BINARY-LONG.
01 fl      BINARY-LONG.
01 fin     BINARY-LONG.
01 closed  BINARY-LONG.
01 has-esc BINARY-LONG.
01 dc      PIC X.
01 qc      PIC X.
01 xc      PIC X.
01 cc      PIC X.
01 fb      PIC X(4194304).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n four-n ok
    IF ok = 0 GOBACK END-IF
    MOVE "," TO dc
    MOVE '"' TO qc
    MOVE X"5C" TO xc
    MOVE 1 TO has-esc
    IF BI-ARGC >= 2
        CALL "bi_str" USING BI-CALL two-n sep
        IF sep-i = 0
            CALL "rt_throw" USING "ValueError\" "str_getcsv(): Argument #2 ($separator) must be a single character\"
            GOBACK
        END-IF
        MOVE g-heap(sep-h:1) TO dc
    END-IF
    IF BI-ARGC >= 3
        CALL "bi_str" USING BI-CALL three-n enc
        IF enc-i = 0
            CALL "rt_throw" USING "ValueError\" "str_getcsv(): Argument #3 ($enclosure) must be a single character\"
            GOBACK
        END-IF
        MOVE g-heap(enc-h:1) TO qc
    END-IF
    IF BI-ARGC >= 4
        CALL "bi_str" USING BI-CALL four-n esc
        IF esc-i = 0
            MOVE 0 TO has-esc
        ELSE
            MOVE g-heap(esc-h:1) TO xc
        END-IF
    END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO nlen
    IF nlen > 0
        IF g-heap(s-h + nlen - 1:1) = X"0A"
            SUBTRACT 1 FROM nlen
        END-IF
    END-IF
    IF nlen > 0
        IF g-heap(s-h + nlen - 1:1) = X"0D"
            SUBTRACT 1 FROM nlen
        END-IF
    END-IF
    CALL "arr_alloc" USING h
    IF nlen = 0
        *> an empty line gives one null field
        MOVE T-NULL TO piece-t
        MOVE 0 TO piece-h piece-i
        CALL "arr_append" USING h piece ap
    ELSE
        MOVE 1 TO k
        MOVE 0 TO fin
        PERFORM UNTIL fin = 1
            PERFORM PARSE-FIELD
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.

*> one field starting at k; leaves k on the delimiter that follows it, or past the end
PARSE-FIELD.
    MOVE 0 TO fl closed
    *> leading blanks are kept, unless an enclosure follows them
    MOVE k TO t
    PERFORM UNTIL t > nlen
        MOVE g-heap(s-h + t - 1:1) TO cc
        IF (cc = " " OR cc = X"09") AND cc NOT = dc
            ADD 1 TO t
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF t <= nlen
        MOVE g-heap(s-h + t - 1:1) TO cc
        IF cc = qc
            MOVE t TO k
            ADD 1 TO k
            PERFORM UNTIL k > nlen OR closed = 1
                MOVE g-heap(s-h + k - 1:1) TO cc
                IF has-esc = 1 AND cc = xc AND cc NOT = qc AND k < nlen
                    *> an escape keeps the next character as it is
                    PERFORM ADD-CHAR
                    ADD 1 TO k
                    MOVE g-heap(s-h + k - 1:1) TO cc
                    PERFORM ADD-CHAR
                    ADD 1 TO k
                ELSE
                    IF cc = qc
                        IF k < nlen
                            IF g-heap(s-h + k:1) = qc
                                PERFORM ADD-CHAR
                                ADD 2 TO k
                            ELSE
                                ADD 1 TO k
                                MOVE 1 TO closed
                            END-IF
                        ELSE
                            ADD 1 TO k
                            MOVE 1 TO closed
                        END-IF
                    ELSE
                        PERFORM ADD-CHAR
                        ADD 1 TO k
                    END-IF
                END-IF
            END-PERFORM
            *> PHP reads its terminating NUL as an escaped character when the
            *> escape char is NUL and the enclosure never closes
            IF closed = 0 AND has-esc = 1 AND xc = X"00"
                MOVE X"00" TO cc
                PERFORM ADD-CHAR
            END-IF
        END-IF
    END-IF
    *> the rest of the field, up to the delimiter
    PERFORM UNTIL k > nlen
        MOVE g-heap(s-h + k - 1:1) TO cc
        IF cc = dc
            EXIT PERFORM
        END-IF
        PERFORM ADD-CHAR
        ADD 1 TO k
    END-PERFORM
    MOVE T-STRING TO piece-t
    IF fl = 0
        MOVE 0 TO piece-h piece-i
    ELSE
        CALL "str_make" USING fb fl piece
    END-IF
    CALL "arr_append" USING h piece ap
    IF k > nlen
        MOVE 1 TO fin
    ELSE
        ADD 1 TO k
    END-IF.

ADD-CHAR.
    ADD 1 TO fl
    MOVE cc TO fb(fl:1).

END PROGRAM bi_str_getcsv.
