>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strip_tags.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==al==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok     BINARY-LONG.
01 src-b  BINARY-LONG.
01 src-n  BINARY-LONG.
01 p      BINARY-LONG.
01 e      BINARY-LONG.
01 k      BINARY-LONG.
01 o      BINARY-LONG.
01 nl     BINARY-LONG.
01 nm     PIC X(64).
01 qc     PIC X.
01 nx     PIC X.
01 cc     PIC X.
01 nal    BINARY-LONG VALUE 0.
01 al-tab.
   05 al-name PIC X(64) OCCURS 64 TIMES.
01 al-start BINARY-LONG.
01 al-len   BINARY-LONG.
01 found  BINARY-LONG.
01 j      BINARY-LONG.
01 stopf  BINARY-LONG.
01 started BINARY-LONG.
01 kind   BINARY-LONG.
01 depth  BINARY-LONG.
01 tb     BINARY-LONG.
01 okf    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 0 TO nal
    MOVE SPACES TO al-tab
    IF BI-ARGC = 2
        CALL "bi_str" USING BI-CALL two-n al
        IF al-i > 0
            PERFORM ALLOW-LIST
        END-IF
    END-IF
    MOVE s-h TO src-b
    MOVE s-i TO src-n
    MOVE g-htop TO o
    MOVE 1 TO p
    PERFORM UNTIL p > src-n
        PERFORM DO-CHAR
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

*> The allowed list holds "<name>" segments. As PHP's strstr over the
*> list does, a segment runs from a '<' to the next '>' with no '<' between.
ALLOW-LIST.
    MOVE al-h TO src-b
    MOVE al-i TO src-n
    MOVE 0 TO al-start
    PERFORM VARYING p FROM 1 BY 1 UNTIL p > src-n OR nal >= 64
        MOVE g-heap(src-b + p - 1:1) TO cc
        IF cc = "<"
            MOVE p TO al-start
        END-IF
        IF cc = ">" AND al-start > 0
            COMPUTE al-len = p - al-start - 1
            IF al-len > 0 AND al-len <= 64
                ADD 1 TO nal
                MOVE FUNCTION LOWER-CASE(g-heap(src-b + al-start:al-len))
                    TO al-name(nal)
            END-IF
            MOVE 0 TO al-start
        END-IF
    END-PERFORM
    MOVE s-h TO src-b
    MOVE s-i TO src-n.

*> Copy one character, or skip a NUL, a tag or a comment starting at p.
DO-CHAR.
    MOVE g-heap(src-b + p - 1:1) TO cc
    MOVE SPACE TO nx
    IF cc = "<" AND p < src-n
        MOVE g-heap(src-b + p:1) TO nx
    END-IF
    IF cc = x"00"
        *> PHP drops NUL bytes outside tags
        ADD 1 TO p
    ELSE
        IF cc = "<" AND nx NOT = SPACE AND nx NOT = x"09"
                AND nx NOT = x"0A" AND nx NOT = x"0D"
            PERFORM TAG
        ELSE
            MOVE cc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            ADD 1 TO p
        END-IF
    END-IF.

*> The tag at p. A normal tag is written to the tag buffer at g-htop and
*> kept only when it is allowed; comments and "<?" are copied raw.
TAG.
    MOVE g-htop TO tb
    PERFORM FIND-TAG-END
    IF kind = 0
        PERFORM SCAN-TAG
        IF found = 1
            PERFORM NAME-BUF
        END-IF
    ELSE
        IF found = 1
            PERFORM TAG-NAME
        END-IF
    END-IF
    IF found = 0
        COMPUTE e = src-n + 1
    END-IF
    MOVE 0 TO okf
    IF found = 1
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > nal OR okf = 1
            IF al-name(j) = nm
                MOVE 1 TO okf
            END-IF
        END-PERFORM
    END-IF
    IF kind = 0
        IF okf = 0
            MOVE tb TO g-htop
        END-IF
    ELSE
        IF okf = 1
            PERFORM VARYING k FROM p BY 1 UNTIL k > e
                MOVE g-heap(src-b + k - 1:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-PERFORM
        END-IF
    END-IF
    COMPUTE p = e + 1.

*> Sets found = 1 and e = index of the closing '>' of a comment or "<?"
*> tag at p. Sets kind 1 (comment), 2 ("<?") or 0 (a normal tag, scanned
*> by SCAN-TAG).
FIND-TAG-END.
    MOVE 0 TO found
    MOVE 0 TO e
    MOVE 0 TO kind
    IF nx = "!" AND p + 3 <= src-n
        IF g-heap(src-b + p:3) = "!--"
            MOVE 1 TO kind
            COMPUTE k = p + 4
            PERFORM UNTIL k + 2 > src-n OR found = 1
                IF g-heap(src-b + k - 1:3) = "-->"
                    MOVE 1 TO found
                    COMPUTE e = k + 2
                ELSE
                    ADD 1 TO k
                END-IF
            END-PERFORM
        END-IF
    END-IF
    IF found = 0 AND nx = "?" AND kind = 0
        MOVE 2 TO kind
        COMPUTE k = p + 2
        MOVE SPACE TO qc
        PERFORM UNTIL k + 1 > src-n OR found = 1
            MOVE g-heap(src-b + k - 1:1) TO cc
            IF qc NOT = SPACE
                IF cc = qc
                    MOVE SPACE TO qc
                END-IF
            ELSE
                IF cc = '"' OR cc = "'"
                    MOVE cc TO qc
                ELSE
                    IF cc = "?" AND g-heap(src-b + k:1) = ">"
                        MOVE 1 TO found
                        COMPUTE e = k + 1
                    END-IF
                END-IF
            END-IF
            IF found = 0
                ADD 1 TO k
            END-IF
        END-PERFORM
        IF found = 0
            *> unbalanced quotes: the first "?>" ends it
            COMPUTE k = p + 2
            PERFORM UNTIL k + 1 > src-n OR found = 1
                IF g-heap(src-b + k - 1:2) = "?>"
                    MOVE 1 TO found
                    COMPUTE e = k + 1
                ELSE
                    ADD 1 TO k
                END-IF
            END-PERFORM
        END-IF
    END-IF.

*> A normal tag at p (its '<' is the first character of the buffer).
*> Writes the buffer at g-htop as PHP's tag buffer does: a nested '<'
*> opens a level and '>' closes one (neither is kept), and '<' or '>'
*> inside quotes is not kept. Sets found = 1 and e at the closing '>'.
SCAN-TAG.
    MOVE 0 TO found
    MOVE 0 TO e
    MOVE 0 TO depth
    MOVE SPACE TO qc
    MOVE g-heap(src-b + p - 1:1) TO g-heap(g-htop:1)
    ADD 1 TO g-htop
    COMPUTE k = p + 1
    PERFORM UNTIL k > src-n OR found = 1
        MOVE g-heap(src-b + k - 1:1) TO cc
        EVALUATE TRUE
            WHEN cc = "<"
                IF qc = SPACE
                    ADD 1 TO depth
                END-IF
            WHEN cc = ">" AND depth > 0
                SUBTRACT 1 FROM depth
            WHEN cc = ">"
                IF qc = SPACE
                    MOVE cc TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    MOVE 1 TO found
                    MOVE k TO e
                END-IF
            WHEN cc = '"' OR cc = "'"
                MOVE cc TO g-heap(g-htop:1)
                ADD 1 TO g-htop
                IF qc = SPACE
                    MOVE cc TO qc
                ELSE
                    IF cc = qc
                        MOVE SPACE TO qc
                    END-IF
                END-IF
            WHEN OTHER
                MOVE cc TO g-heap(g-htop:1)
                ADD 1 TO g-htop
        END-EVALUATE
        IF found = 0
            ADD 1 TO k
        END-IF
    END-PERFORM.

*> Name of the tag in the buffer at tb (as php_tag_find): lower case,
*> leading spaces and a '/' before the name or before '>' dropped, the
*> name ends at a space or at '>'. Into nm.
NAME-BUF.
    MOVE SPACES TO nm
    MOVE 0 TO nl
    MOVE 0 TO stopf
    MOVE 0 TO started
    COMPUTE k = tb + 1
    PERFORM UNTIL k >= g-htop OR stopf = 1
        MOVE g-heap(k:1) TO cc
        IF cc = ">"
            MOVE 1 TO stopf
        ELSE
            IF cc = SPACE OR cc = x"09" OR cc = x"0A" OR cc = x"0D"
                    OR cc = x"0B" OR cc = x"0C"
                IF started = 1
                    MOVE 1 TO stopf
                END-IF
            ELSE
                IF NOT (cc = "/" AND (k = tb + 1 OR g-heap(k + 1:1) = ">"))
                    MOVE 1 TO started
                    IF nl < 64
                        ADD 1 TO nl
                        MOVE FUNCTION LOWER-CASE(cc) TO nm(nl:1)
                    END-IF
                END-IF
            END-IF
        END-IF
        ADD 1 TO k
    END-PERFORM.

*> Name of the raw tag at p (for comments and "<?"): lower case, into nm.
TAG-NAME.
    MOVE SPACES TO nm
    MOVE 0 TO nl
    COMPUTE k = p + 1
    IF k <= src-n
        IF g-heap(src-b + k - 1:1) = "/"
            ADD 1 TO k
        END-IF
    END-IF
    MOVE 0 TO stopf
    PERFORM UNTIL k > src-n OR stopf = 1
        MOVE g-heap(src-b + k - 1:1) TO cc
        IF cc = SPACE OR cc = ">" OR cc = "/" OR cc = x"09"
                OR cc = x"0A" OR cc = x"0D" OR nl >= 64
            MOVE 1 TO stopf
        ELSE
            ADD 1 TO nl
            MOVE cc TO nm(nl:1)
            ADD 1 TO k
        END-IF
    END-PERFORM
    MOVE FUNCTION LOWER-CASE(nm) TO nm.

END PROGRAM bi_strip_tags.
