>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_hebrev.
*> Port of PHP's hebrev() (ext/standard/string.c). Stage 1 reverses runs of
*> Hebrew letters (mirroring brackets); stage 2 emits lines, or chunks of at
*> most max_chars bytes, from the end of the text. All indices are 0-based as
*> in C: byte k of a buffer based at heap offset B is g-heap(B + k : 1).
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 mx    BINARY-DOUBLE SIGNED VALUE 0.
01 n     BINARY-DOUBLE SIGNED.
01 hb    BINARY-DOUBLE SIGNED.
01 ob    BINARY-DOUBLE SIGNED.
01 bs    BINARY-DOUBLE SIGNED.
01 be    BINARY-DOUBLE SIGNED.
01 tgt   BINARY-DOUBLE SIGNED.
01 typ   BINARY-LONG.
01 ii    BINARY-DOUBLE SIGNED.
01 bbeg  BINARY-DOUBLE SIGNED.
01 eend  BINARY-DOUBLE SIGNED.
01 tg    BINARY-DOUBLE SIGNED.
01 cnt   BINARY-DOUBLE SIGNED.
01 nb    BINARY-DOUBLE SIGNED.
01 ncnt  BINARY-DOUBLE SIGNED.
01 orig  BINARY-DOUBLE SIGNED.
01 donef BINARY-LONG.
01 cc    PIC X.
01 o-ord BINARY-LONG.
01 f-heb BINARY-LONG.
01 f-bl  BINARY-LONG.
01 f-pu  BINARY-LONG.
01 f-nl  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO n
    IF n = 0 GOBACK END-IF
    MOVE 0 TO mx
    IF BI-ARGC >= 2 CALL "bi_int" USING BI-CALL two-n mx END-IF
    *> heb buffer at hb (n bytes), output at ob (n bytes)
    MOVE g-htop TO hb
    COMPUTE ob = hb + n
    COMPUTE g-htop = ob + n
    *> stage 1: logical to visual, block by block. ENG blocks keep their
    *> order, HEB blocks are reversed; blocks are written from the end.
    MOVE 0 TO bs
    MOVE 0 TO be
    MOVE g-heap(s-h : 1) TO cc
    PERFORM CLASSIFY-CH
    IF f-heb = 1 MOVE 2 TO typ ELSE MOVE 1 TO typ END-IF
    COMPUTE tgt = n - 1
    PERFORM WITH TEST AFTER UNTIL be >= n - 1
        IF typ = 2
            PERFORM UNTIL be >= n - 1
                MOVE g-heap(s-h + be + 1 : 1) TO cc
                PERFORM CLASSIFY-CH
                IF f-heb = 1 OR f-bl = 1 OR f-pu = 1 OR f-nl = 1
                    ADD 1 TO be
                ELSE
                    EXIT PERFORM
                END-IF
            END-PERFORM
            PERFORM VARYING ii FROM bs BY 1 UNTIL ii > be
                MOVE g-heap(s-h + ii : 1) TO cc
                PERFORM MIRROR-CH
                MOVE cc TO g-heap(hb + tgt : 1)
                SUBTRACT 1 FROM tgt
            END-PERFORM
            MOVE 1 TO typ
        ELSE
            PERFORM UNTIL be >= n - 1
                MOVE g-heap(s-h + be + 1 : 1) TO cc
                PERFORM CLASSIFY-CH
                IF f-heb = 0 AND f-nl = 0
                    ADD 1 TO be
                ELSE
                    EXIT PERFORM
                END-IF
            END-PERFORM
            PERFORM UNTIL be <= bs
                MOVE g-heap(s-h + be : 1) TO cc
                PERFORM CLASSIFY-CH
                IF (f-bl = 1 OR f-pu = 1) AND cc NOT = "/" AND cc NOT = "-"
                    SUBTRACT 1 FROM be
                ELSE
                    EXIT PERFORM
                END-IF
            END-PERFORM
            PERFORM VARYING ii FROM be BY -1 UNTIL ii < bs
                MOVE g-heap(s-h + ii : 1) TO cc
                MOVE cc TO g-heap(hb + tgt : 1)
                SUBTRACT 1 FROM tgt
            END-PERFORM
            MOVE 2 TO typ
        END-IF
        COMPUTE bs = be + 1
    END-PERFORM
    *> stage 2: emit from the end, by line or by at most mx bytes
    COMPUTE bbeg = n - 1
    MOVE bbeg TO eend
    MOVE 0 TO tg
    MOVE 0 TO donef
    PERFORM UNTIL donef = 1
        MOVE 0 TO cnt
        PERFORM UNTIL NOT ((mx = 0 OR (mx > 0 AND cnt < mx)) AND bbeg > 0)
            ADD 1 TO cnt
            SUBTRACT 1 FROM bbeg
            MOVE g-heap(hb + bbeg : 1) TO cc
            PERFORM CLASSIFY-CH
            IF f-nl = 1
                PERFORM UNTIL bbeg <= 0
                    MOVE g-heap(hb + bbeg - 1 : 1) TO cc
                    PERFORM CLASSIFY-CH
                    IF f-nl = 1
                        SUBTRACT 1 FROM bbeg
                        ADD 1 TO cnt
                    ELSE
                        EXIT PERFORM
                    END-IF
                END-PERFORM
                EXIT PERFORM
            END-IF
        END-PERFORM
        *> try to avoid breaking words
        IF mx >= 0 AND cnt = mx
            MOVE cnt TO ncnt
            MOVE bbeg TO nb
            PERFORM UNTIL ncnt <= 0
                MOVE g-heap(hb + nb : 1) TO cc
                PERFORM CLASSIFY-CH
                IF f-bl = 1 OR f-nl = 1
                    EXIT PERFORM
                END-IF
                ADD 1 TO nb
                SUBTRACT 1 FROM ncnt
            END-PERFORM
            IF ncnt > 0
                MOVE nb TO bbeg
            END-IF
        END-IF
        MOVE bbeg TO orig
        MOVE g-heap(hb + bbeg : 1) TO cc
        PERFORM CLASSIFY-CH
        IF f-bl = 1
            MOVE FUNCTION CHAR(11) TO g-heap(hb + bbeg : 1)
        END-IF
        PERFORM UNTIL bbeg > eend
            MOVE g-heap(hb + bbeg : 1) TO cc
            PERFORM CLASSIFY-CH
            IF f-nl = 1
                ADD 1 TO bbeg
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
        PERFORM VARYING ii FROM bbeg BY 1 UNTIL ii > eend
            MOVE g-heap(hb + ii : 1) TO g-heap(ob + tg : 1)
            ADD 1 TO tg
        END-PERFORM
        PERFORM VARYING ii FROM orig BY 1 UNTIL ii > eend
            MOVE g-heap(hb + ii : 1) TO cc
            PERFORM CLASSIFY-CH
            IF f-nl = 0
                EXIT PERFORM
            END-IF
            MOVE cc TO g-heap(ob + tg : 1)
            ADD 1 TO tg
        END-PERFORM
        MOVE orig TO bbeg
        IF bbeg = 0
            MOVE 1 TO donef
        ELSE
            SUBTRACT 1 FROM bbeg
            MOVE bbeg TO eend
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE ob TO R-H
    MOVE tg TO R-I
    GOBACK.

*> classify cc: f-heb (bytes 224..250), f-bl (space, tab), f-pu (ispunct),
*> f-nl (newline or carriage return)
CLASSIFY-CH.
    MOVE FUNCTION ORD(cc) TO o-ord
    MOVE 0 TO f-heb f-bl f-pu f-nl
    IF o-ord >= 225 AND o-ord <= 251 MOVE 1 TO f-heb END-IF
    IF o-ord = 33 OR o-ord = 10 MOVE 1 TO f-bl END-IF
    IF o-ord = 11 OR o-ord = 14 MOVE 1 TO f-nl END-IF
    IF (o-ord >= 34 AND o-ord <= 48) OR (o-ord >= 59 AND o-ord <= 65)
       OR (o-ord >= 92 AND o-ord <= 97) OR (o-ord >= 124 AND o-ord <= 127)
        MOVE 1 TO f-pu
    END-IF.

*> swap a bracket or slash for its mirror image, as PHP does in HEB runs
MIRROR-CH.
    EVALUATE TRUE
        WHEN cc = "(" MOVE ")" TO cc
        WHEN cc = ")" MOVE "(" TO cc
        WHEN cc = "[" MOVE "]" TO cc
        WHEN cc = "]" MOVE "[" TO cc
        WHEN cc = "{" MOVE "}" TO cc
        WHEN cc = "}" MOVE "{" TO cc
        WHEN cc = "<" MOVE ">" TO cc
        WHEN cc = ">" MOVE "<" TO cc
        WHEN cc = FUNCTION CHAR(93) MOVE "/" TO cc
        WHEN cc = "/" MOVE FUNCTION CHAR(93) TO cc
    END-EVALUATE.
END PROGRAM bi_hebrev.
