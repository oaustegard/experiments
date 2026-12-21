>>SOURCE FORMAT IS FREE
*> htmlspecialchars_decode(string, flags = ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML401):
*> decodes only &amp; &lt; &gt; and the quotes (&quot; with ENT_COMPAT,
*> &#039; / &#39; / &#x27; with ENT_QUOTES). Other entities are left alone.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_htmlspecialchars_decode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 fl      BINARY-DOUBLE SIGNED VALUE 3.
01 flv     BINARY-DOUBLE SIGNED.
01 i       BINARY-DOUBLE SIGNED.
01 j       BINARY-DOUBLE SIGNED.
01 k       BINARY-DOUBLE SIGNED.
01 lim     BINARY-DOUBLE SIGNED.
01 semi    BINARY-DOUBLE SIGNED.
01 nlen    BINARY-DOUBLE SIGNED.
01 cp      BINARY-DOUBLE SIGNED.
01 base    BINARY-DOUBLE SIGNED.
01 p       BINARY-DOUBLE SIGNED.
01 dv      BINARY-DOUBLE SIGNED.
01 bv      BINARY-DOUBLE SIGNED.
01 bad     BINARY-LONG.
01 dok     BINARY-LONG.
01 done    BINARY-LONG.
01 chok    BINARY-LONG.
01 o       BINARY-LONG.
01 chx     PIC X.
01 cc      PIC X.
01 nm      PIC X(32).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 3 TO fl
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n flv
        MOVE flv TO fl
    END-IF
    MOVE g-htop TO o
    MOVE 1 TO i
    PERFORM UNTIL i > s-i
        MOVE g-heap(s-h + i - 1:1) TO chx
        MOVE 0 TO done
        IF chx = "&"
            PERFORM TRY-ENT
        END-IF
        IF done = 0
            MOVE chx TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-IF
        ADD 1 TO i
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

*> Try to decode the entity starting at i (the "&"). On success sets done=1,
*> emits the character and moves i to the ";".
TRY-ENT.
    COMPUTE j = i + 1
    MOVE 0 TO semi
    MOVE 0 TO bad
    COMPUTE lim = i + 10
    IF lim > s-i MOVE s-i TO lim END-IF
    PERFORM VARYING k FROM j BY 1 UNTIL k > lim OR semi > 0 OR bad = 1
        IF g-heap(s-h + k - 1:1) = ";"
            MOVE k TO semi
        ELSE
            PERFORM CHK-CHAR
            IF chok = 0 MOVE 1 TO bad END-IF
        END-IF
    END-PERFORM
    IF semi > 0
        COMPUTE nlen = semi - j
        IF nlen >= 1 AND nlen <= 9
            MOVE SPACES TO nm
            MOVE g-heap(s-h + j - 1:nlen) TO nm(1:nlen)
            MOVE 0 TO cp
            IF nm(1:1) = "#"
                PERFORM PARSE-NUM
            ELSE
                PERFORM NAMED-ENT
            END-IF
            *> double quote needs ENT_COMPAT (bit 1), single quote needs bit 0
            IF cp = 34 AND FUNCTION MOD(fl, 4) < 2 MOVE 0 TO cp END-IF
            IF cp = 39 AND FUNCTION MOD(fl, 2) = 0 MOVE 0 TO cp END-IF
            IF cp > 0
                MOVE FUNCTION CHAR(cp + 1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
                MOVE semi TO i
                MOVE 1 TO done
            END-IF
        END-IF
    END-IF.

*> chok = 1 if the character is a letter, digit or '#'
CHK-CHAR.
    MOVE 0 TO chok
    MOVE g-heap(s-h + k - 1:1) TO cc
    IF cc >= "0" AND cc <= "9" MOVE 1 TO chok END-IF
    IF cc >= "A" AND cc <= "Z" MOVE 1 TO chok END-IF
    IF cc >= "a" AND cc <= "z" MOVE 1 TO chok END-IF
    IF cc = "#" MOVE 1 TO chok END-IF.

PARSE-NUM.
    MOVE 10 TO base
    MOVE 2 TO p
    MOVE 0 TO bad
    IF nm(2:1) = "x" OR nm(2:1) = "X"
        MOVE 16 TO base
        MOVE 3 TO p
    END-IF
    IF nlen < p MOVE 1 TO bad END-IF
    PERFORM UNTIL p > nlen OR bad = 1
        PERFORM DIGIT-VAL
        IF dok = 0
            MOVE 1 TO bad
        ELSE
            COMPUTE cp = cp * base + dv
            IF cp > 1000 MOVE 1 TO bad END-IF
        END-IF
        ADD 1 TO p
    END-PERFORM
    IF bad = 1 MOVE 0 TO cp END-IF
    *> only the characters that htmlspecialchars writes are decoded
    IF cp NOT = 34 AND cp NOT = 38 AND cp NOT = 39 AND cp NOT = 60 AND cp NOT = 62
        MOVE 0 TO cp
    END-IF.

DIGIT-VAL.
    MOVE 0 TO dok
    MOVE nm(p:1) TO cc
    MOVE FUNCTION UPPER-CASE(cc) TO cc
    IF cc >= "0" AND cc <= "9"
        COMPUTE dv = FUNCTION ORD(cc) - FUNCTION ORD("0")
        MOVE 1 TO dok
    ELSE
        IF base = 16 AND cc >= "A" AND cc <= "F"
            COMPUTE dv = FUNCTION ORD(cc) - FUNCTION ORD("A") + 10
            MOVE 1 TO dok
        END-IF
    END-IF.

NAMED-ENT.
    EVALUATE nm
        WHEN "amp" MOVE 38 TO cp
        WHEN "lt" MOVE 60 TO cp
        WHEN "gt" MOVE 62 TO cp
        WHEN "quot" MOVE 34 TO cp
        *> &apos; is an entity only in XML1, XHTML and HTML5 (doc-type bits 16..48)
        WHEN "apos"
            IF FUNCTION MOD(fl, 64) >= 16
                MOVE 39 TO cp
            ELSE
                MOVE 0 TO cp
            END-IF
        WHEN OTHER MOVE 0 TO cp
    END-EVALUATE.

END PROGRAM bi_htmlspecialchars_decode.
